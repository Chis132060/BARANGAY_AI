import json
import logging
from typing import Dict, Any, List

logger = logging.getLogger(__name__)

class ValidationResult:
    def __init__(self, is_valid: bool, status: str, errors: List[str]):
        self.is_valid = is_valid
        self.status = status # 'PASS', 'FAIL', 'PARTIAL'
        self.errors = errors

class ResponseValidator:
    """
    Post-generation check.
    Performs deterministic schema/citation/evidence checks and, where necessary,
    a separate claim-evaluation step. It never assumes an answer is grounded
    simply because citations exist.
    """
    
    def validate_schema(self, content: str) -> ValidationResult:
        """Level 1: Deterministic schema validation"""
        try:
            # Handle markdown code blocks
            clean_content = content.strip()
            if clean_content.startswith("```json"):
                clean_content = clean_content[7:-3]
            elif clean_content.startswith("```"):
                clean_content = clean_content[3:-3]
                
            data = json.loads(clean_content)
            
            # Check required fields based on our ChatResponse structure
            required_fields = ["answer"]
            missing = [f for f in required_fields if not isinstance(data,dict) or f not in data]
            
            if not isinstance(data,dict) or not isinstance(data.get("answer"),str) or not data["answer"].strip():
                return ValidationResult(False, "FAIL", ["Answer must be a nonempty string"])
            if missing:
                return ValidationResult(False, "FAIL", [f"Missing required fields: {missing}"])
                
            return ValidationResult(True, "PASS", [])
        except json.JSONDecodeError as e:
            return ValidationResult(False, "FAIL", [f"Invalid JSON format: {e}"])
            
    def validate_citations(self, response_data: Dict[str, Any], provided_context_ids: List[str]) -> ValidationResult:
        """Level 1: Ensure any citations claimed by the LLM were actually provided in the context."""
        claimed_sources = response_data.get("sources", [])
        if not isinstance(claimed_sources,list) or not all(isinstance(s,str) for s in claimed_sources):
            return ValidationResult(False,"FAIL",["Invalid citation list"])
        invalid_sources = [s for s in claimed_sources if s not in provided_context_ids]
        
        if invalid_sources:
            return ValidationResult(False, "FAIL", [f"Model hallucinated citations not provided in context: {invalid_sources}"])
            
        return ValidationResult(True, "PASS", [])

    def validate(self, llm_response_content: str, provided_context_ids: List[str]) -> ValidationResult:
        """
        Master validation orchestrator.
        Runs Level 1 deterministic checks.
        (Future extension: Level 2 Evidence matching via secondary LLM call)
        """
        schema_result = self.validate_schema(llm_response_content)
        if not schema_result.is_valid:
            return schema_result
            
        # Parse for next steps
        try:
            clean_content = llm_response_content.strip()
            if clean_content.startswith("```json"):
                clean_content = clean_content[7:-3]
            elif clean_content.startswith("```"):
                clean_content = clean_content[3:-3]
            data = json.loads(clean_content)
        except Exception:
            return ValidationResult(False, "FAIL", ["Failed to parse after schema check."])
            
        citation_result = self.validate_citations(data, provided_context_ids)
        if not citation_result.is_valid:
            return citation_result
            
        # If all pass
        return ValidationResult(True, "PASS", [])

    def validate_candidate(self, content, data, allowed_ids, chunks, has_tools):
        """Return display citations on acceptance, or None to retry generation."""
        from services.ingestion.claim_evidence import check_document_claims, citation_label

        if not self.validate(content, allowed_ids).is_valid:
            return None
        sources = data.get("sources", [])
        documents = {str(chunk["id"]): chunk for chunk in chunks}
        tool_only = has_tools and sources and all(s not in documents for s in sources)
        if documents and not tool_only:
            evidence = {key: chunk["content"] for key, chunk in documents.items()}
            if not check_document_claims(data, evidence):
                return None
        return [citation_label(documents[s]) if s in documents else s for s in sources]
