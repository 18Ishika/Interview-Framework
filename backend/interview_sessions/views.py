from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.decorators import authentication_classes
from rest_framework.decorators import permission_classes
from rest_framework.permissions import IsAuthenticated
from tech_int.services.groq_feedback import generate_executive_summary
from users.authentication import ClerkAuthentication
from django.utils import timezone
from .models import Session, TechnicalRound, HrRound
from .serializers import MediaUploadSerializer
from .services.cloudinary_service import CloudinaryService


class TechnicalRoundUploadView(APIView):
    """
    POST /api/interview/technical/upload/

    Upload video and/or audio recordings for a Technical Round.

    Request body (multipart/form-data):
        - session_id (UUID): The interview session ID.
        - video (File, optional): Video recording file.
        - audio (File, optional): Audio recording file.

    At least one of video or audio must be provided.
    """

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        serializer = MediaUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        session_id = serializer.validated_data.get("session_id")
        video_file = serializer.validated_data.get("video")
        audio_file = serializer.validated_data.get("audio")

        # For testing: generate session_id if not provided
        if not session_id:
            import uuid
            session_id = uuid.uuid4()

        # For testing: get the session, or create/use a default one if not found
        user = request.user if (request.user and request.user.is_authenticated) else None
        if not user:
            from django.contrib.auth import get_user_model
            User = get_user_model()
            user = User.objects.first()

        session, _ = Session.objects.get_or_create(id=session_id, defaults={"user": user})

        # Get or create the TechnicalRound record
        tech_round, _ = TechnicalRound.objects.get_or_create(session=session)

        uploaded = {}

        try:
            if video_file:
                video_url = CloudinaryService.upload_video(video_file, session.user.id, session_id, "technical")
                tech_round.video_recording = video_url
                uploaded["video_url"] = video_url

            if audio_file:
                audio_url = CloudinaryService.upload_audio(audio_file, session.user.id, session_id, "technical")
                if not isinstance(tech_round.audio_recording, list):
                    tech_round.audio_recording = []
                tech_round.audio_recording.append(audio_url)
                uploaded["audio_url"] = audio_url
                print("="*10,"\n",uploaded["audio_url"])

            tech_round.save()

        except ValueError as e:
            return Response(
                {"error": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            {
                "message": "Technical round recording(s) uploaded successfully.",
                "session_id": str(session_id),
                "technical_round_id": str(tech_round.id),
                **uploaded,
            },
            status=status.HTTP_200_OK,
        )


class HrRoundUploadView(APIView):
    """
    POST /api/interview/hr/upload/

    Upload video and/or audio recordings for an HR Round.

    Request body (multipart/form-data):
        - session_id (UUID): The interview session ID.
        - video (File, optional): Video recording file.
        - audio (File, optional): Audio recording file.

    At least one of video or audio must be provided.
    """

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        serializer = MediaUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        session_id = serializer.validated_data.get("session_id")
        video_file = serializer.validated_data.get("video")
        audio_file = serializer.validated_data.get("audio")

        # For testing: generate session_id if not provided
        if not session_id:
            import uuid
            session_id = uuid.uuid4()

        # For testing: get the session, or create/use a default one if not found
        user = request.user if (request.user and request.user.is_authenticated) else None
        if not user:
            from django.contrib.auth import get_user_model
            User = get_user_model()
            user = User.objects.first()

        session, _ = Session.objects.get_or_create(id=session_id, defaults={"user": user})

        # Get or create the HrRound record
        hr_round, created = HrRound.objects.get_or_create(session=session)
        if created or not hr_round.started_at:
            hr_round.started_at = timezone.now()

        uploaded = {}

        try:
            if video_file:
                video_url = CloudinaryService.upload_video(video_file, session.user.id, session_id, "hr")
                hr_round.video_recording = video_url
                uploaded["video_url"] = video_url

            if audio_file:
                audio_url = CloudinaryService.upload_audio(audio_file, session.user.id, session_id, "hr")
                if not isinstance(hr_round.audio_recording, list):
                    hr_round.audio_recording = []
                hr_round.audio_recording.append(audio_url)
                uploaded["audio_url"] = audio_url

            hr_round.submitted_at = timezone.now()
            hr_round.save()

        except ValueError as e:
            return Response(
                {"error": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            {
                "message": "HR round recording(s) uploaded successfully.",
                "session_id": str(session_id),
                "hr_round_id": str(hr_round.id),
                **uploaded,
            },
            status=status.HTTP_200_OK,
        )


from django.core.cache import cache
from users.utils.cache_utils import get_history_cache_key, CACHE_TTL_HISTORY

@api_view(["GET"])
@authentication_classes([ClerkAuthentication])
@permission_classes([IsAuthenticated])
def get_interview_history_view(request):
    """
    GET /api/interview/history/

    Returns a summary list of past interview sessions for the logged-in user.
    Shows completed sessions only when BOTH QnA and video analysis are completed.
    Shows 'evaluating' status for sessions where evaluation is currently pending.
    """
    try:
        sessions = Session.objects.filter(user=request.user).order_by("-created_at")

        history = []
        for session in sessions:
            tech_state = "pending"
            hr_state = "pending"

            # 1. Technical Round Evaluation Status Check
            if hasattr(session, "technical_round"):
                tech_round = session.technical_round
                tech_eval = tech_round.evaluation if isinstance(tech_round.evaluation, dict) else {}
                tech_qna = tech_eval.get("qna")
                tech_visual = tech_eval.get("visual")
                qna_done = bool(tech_qna and isinstance(tech_qna, dict) and tech_qna.get("overall_rating"))
                has_video = bool(tech_round.video_recording)
                video_done = bool(tech_visual) if has_video else True

                if qna_done and video_done:
                    tech_state = "completed"
                elif tech_round.submitted_at or session.tech_status in ["in_progress", "completed"] or tech_round.questions_asked or tech_round.audio_recording or tech_round.video_recording:
                    tech_state = "evaluating"

            # 2. HR Round Evaluation Status Check
            if hasattr(session, "hr_round"):
                hr_round = session.hr_round
                hr_eval = hr_round.evaluation if isinstance(hr_round.evaluation, dict) else {}
                hr_qna = hr_eval.get("qna")
                hr_visual = hr_eval.get("visual")
                qna_done = bool(hr_qna and isinstance(hr_qna, dict) and hr_qna.get("overall_rating"))
                has_video = bool(hr_round.video_recording)
                video_done = bool(hr_visual) if has_video else True

                if qna_done:
                    hr_state = "completed"
                elif hr_round.submitted_at or session.hr_status=="in_progress" or hr_round.questions_asked or hr_round.audio_recording or hr_round.video_recording:
                    hr_state = "evaluating"

            is_coding_completed = (session.coding_status == "completed")

            # Filter out sessions that are completely unstarted / pending without any evaluation activity
            if tech_state == "pending" and hr_state == "pending" and not is_coding_completed and session.overall_status != "completed":
                continue

            entry = {
                "session_id": str(session.id),
                "target_role": session.target_role,
                "tech_status": tech_state,
                "hr_status": hr_state,
                "coding_status": session.coding_status,
                "created_at": session.created_at,
            }

            if tech_state in ["completed", "evaluating"] and hasattr(session, "technical_round"):
                tech_round = session.technical_round
                tech_qna = (tech_round.evaluation or {}).get("qna")
                if tech_state == "completed" and isinstance(tech_qna, dict):
                    entry["technical_rating"] = tech_qna.get("overall_rating")
                    entry["technical_summary"] = tech_qna.get("overall_summary")
                entry["technical_submitted_at"] = tech_round.submitted_at or tech_round.created_at or session.created_at

            if hr_state in ["completed", "evaluating"] and hasattr(session, "hr_round"):
                hr_round = session.hr_round
                hr_qna = (hr_round.evaluation or {}).get("qna")
                if hr_state == "completed" and isinstance(hr_qna, dict):
                    entry["hr_rating"] = hr_qna.get("overall_rating")
                    entry["hr_summary"] = hr_qna.get("overall_summary")
                entry["hr_submitted_at"] = hr_round.submitted_at or hr_round.created_at or session.created_at

            if session.coding_status == "completed":
                if hasattr(session, "coding_round"):
                    c_round = session.coding_round
                    entry["coding_score"] = c_round.total_score
                    entry["coding_submitted_at"] = c_round.submitted_at or c_round.created_at or session.created_at
                else:
                    entry["coding_score"] = 0
                    entry["coding_submitted_at"] = session.created_at

            history.append(entry)

        return Response({"history": history})

    except Exception as e:
        return Response({"error": str(e)}, status=500)


@api_view(["GET"])
@authentication_classes([ClerkAuthentication])
@permission_classes([IsAuthenticated])
def get_technical_results_by_session_view(request, session_id):
    """
    GET /api/interview/technical/results/<session_id>/

    Same shape as get_results_view's completed response, but looked up
    by an explicit session_id instead of the Django session — needed so
    past (non-current) technical reports can be reopened from history.
    """
    try:
        tech_round = TechnicalRound.objects.get(
            session_id=session_id, session__user=request.user
        )
    except TechnicalRound.DoesNotExist:
        return Response({"error": "Session not found"}, status=404)
    except Exception as e:
        return Response({"error": str(e)}, status=500)

    eval_data = tech_round.evaluation if isinstance(tech_round.evaluation, dict) else {}
    qna_data = eval_data.get("qna") or {}
    visual_data = eval_data.get("visual") or {}

    qna_done = bool(isinstance(qna_data, dict) and qna_data.get("overall_rating"))
    has_video = bool(tech_round.video_recording)
    video_done = bool(visual_data) if has_video else True

    if not (qna_done and video_done):
        return Response({"status": "evaluating", "message": "Evaluation in progress"})

    posture_metric = {**(visual_data.get("posture") or {})}
    if "head_pose" in visual_data:
        posture_metric["head_pose"] = visual_data["head_pose"]

    eye_contact_metrics = {**(visual_data.get("gaze") or {})}
    if "blink" in visual_data:
        eye_contact_metrics["blink"] = visual_data["blink"]

    voice_metrics = {
        k: visual_data[k]
        for k in ("overall_visual_confidence_score", "duration_seconds", "analyzed_frames")
        if k in visual_data
    }

    return Response({
    "message": "Evaluation completed",
    "status": "completed",
    "report": qna_data,
    "raw_results": tech_round.questions_asked,
    "posture_metric": posture_metric,
    "eye_contact_metrics": eye_contact_metrics,
    "voice_metrics": voice_metrics,
    "target_role": tech_round.session.target_role,
    "started_at": tech_round.started_at,
    "submitted_at": tech_round.submitted_at,
})


import hashlib
import json

EXEC_SUMMARY_CACHE_TTL = 60 * 60 * 24  # 24h


def _visual_snapshot(round_obj):
    """Compact posture / eye-contact / voice scores for the LLM (no event lists)."""
    if not round_obj or not isinstance(round_obj.evaluation, dict):
        return None
    visual = round_obj.evaluation.get("visual")
    if not isinstance(visual, dict):
        return None
    snap = {}
    for label, metric in (
        ("posture", visual.get("posture")),
        ("eye_contact", visual.get("gaze")),
    ):
        if isinstance(metric, dict):
            item = {k: metric[k] for k in ("score", "feedback") if k in metric}
            if item:
                snap[label] = item
    return snap or None


def _summary_cache_key(session_id, round_type, tech_eval, hr_eval, visual):
    """Key includes a hash of the inputs, so a re-evaluated round never
    serves a stale summary."""
    payload = json.dumps([tech_eval, hr_eval, visual], sort_keys=True, default=str)
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    return f"exec_summary:{session_id}:{round_type or 'all'}:{digest}"


@api_view(["GET"])
@authentication_classes([ClerkAuthentication])
@permission_classes([IsAuthenticated])
def get_full_report_view(request, session_id):
    """
    GET /api/interview/full-report/<session_id>/?round=technical|hr

    Returns the AI-generated closing section for the report: executive
    summary, strengths, growth areas and an action plan.

    `round` scopes the summary to the round the report is showing, so a
    technical report never talks about an HR round (and vice versa). If
    omitted, every completed round in the session is included.
    """
    try:
        session = Session.objects.get(id=session_id, user=request.user)
    except Session.DoesNotExist:
        return Response({"error": "Session not found"}, status=404)

    round_type = request.query_params.get("round")
    if round_type not in ("technical", "hr"):
        round_type = None

    tech_round = getattr(session, "technical_round", None)
    hr_round = getattr(session, "hr_round", None)

    tech_eval = (tech_round.evaluation or {}).get("qna") if tech_round else None
    hr_eval = (hr_round.evaluation or {}).get("qna") if hr_round else None

    # Only talk about the round the report is actually showing
    if round_type == "technical":
        hr_eval = None
    elif round_type == "hr":
        tech_eval = None

    if not tech_eval and not hr_eval:
        return Response({"status": "evaluating", "message": "No completed rounds yet"})

    visual_source = hr_round if (round_type == "hr" or not tech_eval) else tech_round
    visual = _visual_snapshot(visual_source)

    cache_key = _summary_cache_key(session_id, round_type, tech_eval, hr_eval, visual)
    exec_summary = cache.get(cache_key)
    if exec_summary is None:
        exec_summary = generate_executive_summary(
            tech_eval, hr_eval, coding_eval=None, visual=visual
        )
        # Don't cache the degraded fallback; let the next open retry the LLM
        if not exec_summary.get("fallback"):
            cache.set(cache_key, exec_summary, EXEC_SUMMARY_CACHE_TTL)

    section_scores = []
    if tech_eval and tech_eval.get("overall_rating"):
        section_scores.append({"label": "Technical", "rating": tech_eval["overall_rating"]})
    if hr_eval and hr_eval.get("overall_rating"):
        section_scores.append({"label": "HR", "rating": hr_eval["overall_rating"]})

    return Response({
        "status": "completed",
        "target_role": session.target_role,
        "overall_summary": exec_summary["overall_summary"],
        "strengths": exec_summary.get("strengths", []),
        "growth_areas": exec_summary.get("growth_areas", []),
        "action_plan": exec_summary.get("action_plan", []),
        "section_scores": section_scores,
    })