from typing import Dict, Optional, Protocol

from engine.models.auth_context import (
    ExecutionAuthContext,
    MissingAuthContextError,
    UnauthorizedExecutionError,
    WorkflowNotFoundError,
    WorkflowRecord,
)


class WorkflowRepository(Protocol):
    def get_workflow_by_id(self, workflow_id: str) -> Optional[WorkflowRecord]:
        ...


class InMemoryWorkflowRepository:
    def __init__(self, workflows: Optional[Dict[str, WorkflowRecord]] = None):
        self._workflows: Dict[str, WorkflowRecord] = workflows or {}

    def add(self, workflow: WorkflowRecord) -> None:
        self._workflows[workflow.id] = workflow

    def get_workflow_by_id(self, workflow_id: str) -> Optional[WorkflowRecord]:
        return self._workflows.get(workflow_id)


class OwnershipGuard:
    def __init__(self, workflow_repo: WorkflowRepository):
        self.workflow_repo = workflow_repo

    def validate(self, auth_context: Optional[ExecutionAuthContext]) -> WorkflowRecord:
        if auth_context is None:
            raise MissingAuthContextError("Execution rejected: missing authentication context.")

        if not auth_context.user_id or not auth_context.user_id.strip():
            raise MissingAuthContextError("Execution rejected: missing authenticated user_id.")

        if not auth_context.workflow_id or not auth_context.workflow_id.strip():
            raise MissingAuthContextError("Execution rejected: missing workflow_id.")

        workflow = self.workflow_repo.get_workflow_by_id(auth_context.workflow_id)
        if workflow is None:
            raise WorkflowNotFoundError(f"Workflow '{auth_context.workflow_id}' not found.")

        if workflow.owner_id != auth_context.user_id:
            raise UnauthorizedExecutionError(
                f"User '{auth_context.user_id}' is not authorized to execute workflow '{workflow.id}'."
            )

        return workflow