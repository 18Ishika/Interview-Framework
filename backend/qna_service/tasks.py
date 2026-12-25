import os
import tempfile
import urllib.request
import logging
from celery import shared_task, chord
from django.db import transaction
from django.utils import timezone
from interview_sessions.models import TechnicalRound, HrRound, Session
from tech_int.services.transcription import transcribe
from tech_int.services.scoring import score_answer
from tech_int.services.groq_feedback import generate_final_feedback

logger = logging.getLogger(__name__)
from hr_int.services.hr_scoring import score_hr_answer


def derive_followup_levels(results, max_followups=2):
    """Infer followup_level when it wasn't saved.

    A question with the same topic and concept as the one right before it is
    treated as its follow-up. Returns True if levels were added.
    """
    if any("followup_level" in r for r in results):
        return False
    if not any(r.get("concept") for r in results):
        return False
    previous, level = None, 0
    for r in results:
        key = (r.get("topic"), r.get("concept"))
        follows = bool(r.get("concept")) and key == previous and level < max_followups
        level = level + 1 if follows else 0
        r["followup_level"] = level
        previous = key
    return True


QUESTION_INPUT_FIELDS = (
    "question",
    "topic",
    "concept",
    "followup_level",
    "audio_url",
    "transcript",
    "status",
)

SCORING_FIELDS = (
    "final_score",
    "keyword_coverage",
    "correctness_score",
    "contradiction_score",
)


def _clean_questions_asked(results):
    """Keep only interview input fields in questions_asked (no grading/feedback)."""
    return [
        {k: r[k] for k in QUESTION_INPUT_FIELDS if k in r}
        for r in results
    ]


def attach_followup_levels(report, results):
    """Copy followup_level and numeric scoring fields from evaluated answers onto report items.

    Matches by question text, falling back to position when both lists have the
    same length. Returns True if the report changed.
    """
    items = report.get("per_question_feedback") or []
    by_text = {r.get("question"): r for r in results}
    same_length = len(items) == len(results)
    changed = False
    for i, item in enumerate(items):
        src = by_text.get(item.get("question")) or (results[i] if same_length else {})
        level = src.get("followup_level")
        if level is not None and item.get("followup_level") != level:
            item["followup_level"] = level
            changed = True
        for key in SCORING_FIELDS:
            if key in src and key not in item:
                item[key] = src[key]
                changed = True
    return changed


@shared_task(bind=True, max_retries=2)
def evaluate_single_answer_task(self, audio_url, question_context, round_type='tech'):
    temp_audio_path = None
    question_text = question_context.get("question", "Unknown Question")
    logger.info(f"[Celery] Starting evaluation task for question: '{question_text}'")
    try:
        fd, temp_audio_path = tempfile.mkstemp(suffix=".webm")
        os.close(fd)

        logger.info(f"[Celery] Downloading audio from: {audio_url}")
        req = urllib.request.Request(audio_url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req) as response, open(temp_audio_path, 'wb') as out_file:
            out_file.write(response.read())

        logger.info("[Celery] Starting transcription...")
        transcript = transcribe(temp_audio_path)

        logger.info(f"[Celery] Starting scoring ({round_type})...")
        scorer = score_hr_answer if round_type == 'hr' else score_answer
        result = scorer(candidate=transcript, question=question_text)

        result.update(question_context)
        result["transcript"] = transcript
        result["audio_url"] = audio_url
        result["status"] = "evaluated"

        return result
    except Exception as e:
        logger.error(f"[Celery] evaluate_single_answer_task failed for '{question_text}': {e}")
        return {
            "status": "failed",
            "error": str(e),
            "transcript": "Audio could not be processed",
            "final_score": 0,
            "feedback": "Evaluation failed due to a processing error.",
            **question_context
        }
    finally:
        if temp_audio_path and os.path.exists(temp_audio_path):
            os.remove(temp_audio_path)


@shared_task(bind=True, max_retries=2)
def finalize_evaluation_chord_task(self, results, session_id, round_type):
    logger.info(f"[Celery] finalize_evaluation_chord_task for Session ID: {session_id}, round: {round_type}")
    try:
        session = Session.objects.get(id=session_id)
        if round_type == 'tech':
            round_instance = session.technical_round
        else:
            round_instance = session.hr_round

        valid_results = [res for res in results if isinstance(res, dict) and "final_score" in res]
        logger.info(f"[Celery] Received {len(results)} results, {len(valid_results)} valid.")

        # If we have valid results, generate a report
        if valid_results:
            logger.info("[Celery] Generating final report using Groq...")
            derive_followup_levels(valid_results)
            report = generate_final_feedback(valid_results)
            attach_followup_levels(report, valid_results)
        else:
            report = {"overall_rating": 0, "overall_summary": "Evaluation failed for all questions."}

        model_cls = TechnicalRound if round_type == 'tech' else HrRound
        with transaction.atomic():
            round_instance = model_cls.objects.select_for_update().get(session=session)
            eval_data = dict(round_instance.evaluation or {})
            eval_data["qna"] = report
            round_instance.evaluation = eval_data
            round_instance.questions_asked = _clean_questions_asked(valid_results)
            round_instance.is_result_acknowledged = False
            round_instance.save(update_fields=["evaluation", "questions_asked", "is_result_acknowledged"])

        if round_type == 'tech':
            session.tech_status = "completed"
            session.save(update_fields=["tech_status"])
        else:
            session.hr_status = "completed"
            session.save(update_fields=["hr_status"])

        logger.info(f"[Celery] Saved QnA evaluation and marked Session {session_id} {round_type}_status as completed.")

        try:
            from users.utils.cache_utils import invalidate_user_caches
            invalidate_user_caches(session.user.id)
        except Exception as cache_e:
            logger.error(f"[Celery] Failed to invalidate cache for user {session.user.id}: {cache_e}")

        try:
            from interview_sessions.services.notifier import NotificationService
            NotificationService.notify_user_evaluation_complete(
                user_id=session.user.clerk_user_id,
                round_type=round_type,
                result_data={
                    "session_id": session_id,
                    "status": "qna_evaluated"
                }
            )
        except Exception as notify_e:
            logger.error(f"[Celery] NotificationService failed: {notify_e}")

        return report
    except Exception as e:
        logger.error(f"[Celery] finalize_evaluation_chord_task failed for Session {session_id}: {e}")
        raise