from fastapi import APIRouter

from app.api.v1.academic import (
    router as academic_router,
    teacher_academic_router,
)
from app.api.v1.assessments import router as assessments_router
from app.api.v1.assignments import router as assignments_router
from app.api.v1.attendance import router as attendance_router
from app.api.v1.auth import router as auth_router
from app.api.v1.campus_tools import router as campus_tools_router
from app.api.v1.communications import router as communications_router
from app.api.v1.grades import router as grades_router
from app.api.v1.guardians import router as guardians_router
from app.api.v1.health import router as health_router
from app.api.v1.id_cards import router as id_cards_router
from app.api.v1.imports import router as imports_router
from app.api.v1.lessons import router as lessons_router
from app.api.v1.memberships import router as memberships_router
from app.api.v1.modules import router as modules_router
from app.api.v1.platform_admins import router as platform_admins_router
from app.api.v1.registrations import router as registrations_router
from app.api.v1.report_cards import router as report_cards_router
from app.api.v1.schools import router as schools_router
from app.api.v1.staff_invites import router as staff_invites_router
from app.api.v1.timetable import router as timetable_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(schools_router)
api_router.include_router(platform_admins_router)
api_router.include_router(memberships_router)
api_router.include_router(academic_router)
api_router.include_router(teacher_academic_router)
api_router.include_router(imports_router)
api_router.include_router(registrations_router)
api_router.include_router(staff_invites_router)
api_router.include_router(guardians_router)
api_router.include_router(lessons_router)
api_router.include_router(modules_router)
api_router.include_router(assignments_router)
api_router.include_router(assessments_router)
api_router.include_router(grades_router)
api_router.include_router(attendance_router)
api_router.include_router(id_cards_router)
api_router.include_router(report_cards_router)
api_router.include_router(timetable_router)
api_router.include_router(communications_router)
api_router.include_router(campus_tools_router)
