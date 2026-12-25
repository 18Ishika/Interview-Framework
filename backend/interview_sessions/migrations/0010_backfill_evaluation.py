from django.db import migrations


def _build_visual(posture_metric, eye_contact_metrics, voice_metrics, qna_metrics=None):
    visual = {}

    if isinstance(posture_metric, dict) and posture_metric:
        posture_copy = dict(posture_metric)
        head_pose = posture_copy.pop("head_pose", None)
        if posture_copy:
            visual["posture"] = posture_copy
        if head_pose:
            visual["head_pose"] = head_pose

    if isinstance(eye_contact_metrics, dict) and eye_contact_metrics:
        gaze_copy = dict(eye_contact_metrics)
        blink = gaze_copy.pop("blink", None)
        if gaze_copy:
            visual["gaze"] = gaze_copy
        if blink:
            visual["blink"] = blink

    if isinstance(voice_metrics, dict) and voice_metrics:
        for key, value in voice_metrics.items():
            visual[key] = value

    if isinstance(qna_metrics, dict) and "overall_visual_confidence_score" in qna_metrics:
        visual.setdefault(
            "overall_visual_confidence_score",
            qna_metrics["overall_visual_confidence_score"],
        )

    return visual


def backfill_evaluation(apps, schema_editor):
    TechnicalRound = apps.get_model("interview_sessions", "TechnicalRound")
    HrRound = apps.get_model("interview_sessions", "HrRound")

    for tech in TechnicalRound.objects.all():
        eval_data = dict(tech.evaluation or {})
        if isinstance(tech.ai_evaluation, dict) and tech.ai_evaluation:
            eval_data["qna"] = tech.ai_evaluation
        visual = _build_visual(
            tech.posture_metric,
            tech.eye_contact_metrics,
            tech.voice_metrics,
        )
        if visual:
            eval_data["visual"] = visual
        if eval_data:
            tech.evaluation = eval_data
            tech.save(update_fields=["evaluation"])

    for hr in HrRound.objects.all():
        eval_data = dict(hr.evaluation or {})
        if isinstance(hr.qna_metrics, dict) and hr.qna_metrics:
            qna_copy = dict(hr.qna_metrics)
            qna_copy.pop("overall_visual_confidence_score", None)
            if qna_copy:
                eval_data["qna"] = qna_copy
        visual = _build_visual(
            hr.posture_metric,
            hr.eye_contact_metrics,
            hr.voice_metrics,
            hr.qna_metrics,
        )
        if visual:
            eval_data["visual"] = visual
        if eval_data:
            hr.evaluation = eval_data
            hr.save(update_fields=["evaluation"])


def reverse_backfill(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("interview_sessions", "0009_add_evaluation_field"),
    ]

    operations = [
        migrations.RunPython(backfill_evaluation, reverse_backfill),
    ]
