from typing import Any, Dict, Optional

from engine.guards.ownership_guard import OwnershipGuard
from engine.models.auth_context import ExecutionAuthContext


class WorkflowExecutionEngine:
    def __init__(self, ownership_guard: OwnershipGuard):
        self.ownership_guard = ownership_guard

    def execute(
        self,
        auth_context: Optional[ExecutionAuthContext],
        trigger_payload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        workflow = self.ownership_guard.validate(auth_context)

        return {
            "status": "authorized",
            "workflow_id": workflow.id,
            "owner_id": workflow.owner_id,
            "trigger_payload": trigger_payload or {},
        }