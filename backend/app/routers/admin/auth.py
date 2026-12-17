"""Router administrativo: Autenticación y sesión de administrador (RNF 002)."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_admin
from app.models.administrador import Administrador
from app.schemas.admin import AdminLoginRequest, AdminLoginResponse, AdminResponse
from app.schemas.common import ErrorResponse
from app.services.auth import authenticate_admin, create_access_token
from app.services.rate_limit import login_rate_limiter

router = APIRouter(prefix="/admin/auth", tags=["Admin: Autenticación"])


def _get_client_ip(request: Request) -> str:
    """Extrae la IP del cliente considerando proxies inversos (X-Forwarded-For)."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post(
    "/login",
    response_model=AdminLoginResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Credenciales inválidas"},
        429: {"model": ErrorResponse, "description": "Demasiados intentos fallidos"},
    },
    summary="Iniciar sesión como administrador",
    description="Valida usuario y contraseña y emite un token JWT Bearer para acceder a la ruta oculta de administración.",
)
async def login_admin(
    request: Request,
    credentials: AdminLoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AdminLoginResponse:
    client_ip = _get_client_ip(request)
    allowed, retry_after = login_rate_limiter.check_rate_limit(client_ip)
    if not allowed:
        minutos = max(1, (retry_after + 59) // 60)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos fallidos. Intenta nuevamente en {minutos} min.",
            headers={"Retry-After": str(retry_after)},
        )

    admin = await authenticate_admin(db, credentials.username, credentials.password)
    if not admin:
        login_rate_limiter.record_failure(client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    login_rate_limiter.clear_attempts(client_ip)
    # Generar token JWT con el username en el campo 'sub'
    token = create_access_token(data={"sub": admin.username, "id_admin": admin.id_admin})
    return AdminLoginResponse(
        access_token=token,
        token_type="bearer",
        expires_in=settings.JWT_EXPIRE_MINUTES * 60,
    )


@router.get(
    "/me",
    response_model=AdminResponse,
    summary="Obtener perfil del administrador autenticado",
)
async def obtener_perfil_admin(
    admin: Administrador = Depends(get_current_admin),
) -> Administrador:
    return admin
