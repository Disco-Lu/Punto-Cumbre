"""Limitador de tasa (Rate Limiter) en memoria para protección anti fuerza bruta.

Principios Green Software:
- Sin dependencias externas ni Redis adicional.
- Usa time.monotonic() y poda automática de entradas vencidas para evitar fugas de memoria.
- Se evalúa antes de ejecutar bcrypt en el login para no quemar CPU ante ataques.
"""

from collections import deque
import math
import time


class LoginRateLimiter:
    """Controla intentos fallidos de inicio de sesión por IP en ventana deslizante."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 900) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures: dict[str, deque[float]] = {}

    def _prune(self, key: str, now: float) -> deque[float]:
        """Elimina registros expirados fuera de la ventana y limpia llaves vacías."""
        attempts = self._failures.get(key)
        if not attempts:
            return deque()

        cutoff = now - self.window_seconds
        while attempts and attempts[0] <= cutoff:
            attempts.popleft()

        if not attempts:
            self._failures.pop(key, None)
            return deque()

        return attempts

    def check_rate_limit(self, key: str) -> tuple[bool, int]:
        """Verifica si la IP puede intentar autenticarse.

        Retorna (permitido, segundos_espera).
        """
        now = time.monotonic()
        attempts = self._prune(key, now)
        if len(attempts) >= self.max_attempts:
            elapsed = now - attempts[0]
            retry_after = max(1, int(math.ceil(self.window_seconds - elapsed)))
            return False, retry_after
        return True, 0

    def record_failure(self, key: str) -> None:
        """Registra un intento fallido de inicio de sesión."""
        now = time.monotonic()
        attempts = self._prune(key, now)
        attempts.append(now)
        self._failures[key] = attempts

    def clear_attempts(self, key: str) -> None:
        """Limpia el historial de fallos tras un inicio de sesión exitoso."""
        self._failures.pop(key, None)

    def reset_all(self) -> None:
        """Reinicia todos los contadores (útil en aislamiento de pruebas)."""
        self._failures.clear()


# Instancia global: máximo 5 intentos fallidos cada 15 minutos por IP
login_rate_limiter = LoginRateLimiter(max_attempts=5, window_seconds=900)
