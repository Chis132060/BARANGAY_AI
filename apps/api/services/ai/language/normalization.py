import json
import logging
from typing import Dict, Any, Optional

from langchain_core.messages import SystemMessage, HumanMessage
from services.ai.interfaces import AIRequest
from services.ai.manager import AIProviderManager

logger = logging.getLogger(__name__)

class QueryNormalizer:
    """
    Normalizes Cebuano/Bisaya/Bislish queries into a language-independent Intent Representation.
    It does NOT blindly translate to English; it identifies the core service and intent.
    """
    def __init__(self, provider_manager: AIProviderManager):
        self.provider_manager = provider_manager
        
    def normalize(self, query: str, detected_language: str) -> Dict[str, Any]:
        """
        Transforms "Unsa requirements sa clearance?" into:
        { "intent": "SERVICE_REQUIREMENTS", "service": "BARANGAY_CLEARANCE", "language": "ceb" }
        """
        import re
        q = (query or "").strip()
        # Fast deterministic classification for clear resident/statutory/assistance questions
        # to avoid burning an extra Gemini LLM call on every single message.
        q_low = q.lower()
        if any(k in q_low for k in ("barangay clearance", "certificate of indigency", "certificate of residency", "business permit")):
            service = (
                "BARANGAY_CLEARANCE" if "clearance" in q_low
                else "RESIDENCY_CERTIFICATE" if "residency" in q_low
                else "BUSINESS_PERMIT" if "business permit" in q_low
                else "NONE"
            )
            return {
                "intent": "SERVICE_REQUIREMENTS",
                "service": service,
                "language": detected_language,
                "original_query": query,
            }
        if len(q.split()) >= 2 and re.search(
            r"\b(?:r\.?\s*a\.?\s*\d{3,5}|republic act|act no\.?\s*\d+|ordinance|ordinansa|aics|dswd|cswdd|4ps|pantawid|ayuda|"
            r"vawc|bpo|solo parent|single mom|single dad|senior|lolo|lola|tigulang|pwd|kapansanan|"
            r"theft|robbery|nakaw|ninakawan|holdap|kawat|gikawatan|fire code|sunog|cybercrime|scam|"
            r"revised penal code|katarungang|lupon|blotter|reklamo|kapitbahay|silingan|solid waste|basura|dumping|sanitation|"
            r"malasakit|philhealth|ospital|gamot|tambal|libing|lubong|namatayan|pagkain|krisis|"
            r"bagyo|baha|lindol|linog|drrm|disaster|droga|rabies|kagat ng aso|iro|jobseeker|unang trabaho|"
            r"data privacy|voyeurism|consumer|mamimili|harassment|catcalling|bastos|child|bata|kabataan|bhw|"
            r"citizen'?s? charter)\b",
            q,
            re.I,
        ):
            return {
                "intent": "GENERAL",
                "service": "NONE",
                "language": detected_language,
                "original_query": query,
            }
        system_prompt = (
            "You are a Barangay query normalization engine. Extract the underlying INTENT and SERVICE "
            "from the user's query regardless of the language (English, Cebuano, Bisaya, Tagalog, Mixed).\n"
            "Possible Intents: SERVICE_REQUIREMENTS, SERVICE_FEE, SERVICE_LOCATION, OFFICIAL_INFO, ANNOUNCEMENTS, GENERAL, AMBIGUOUS.\n"
            "Possible Services: BARANGAY_CLEARANCE, BUSINESS_PERMIT, RESIDENCY_CERTIFICATE, NONE.\n"
            "If the query is too short (e.g., 'clearance', 'pila?'), set intent to AMBIGUOUS.\n"
            "Respond ONLY with valid JSON: {\"intent\": \"...\", \"service\": \"...\"}"
        )
        
        request = AIRequest(
            messages=[
                SystemMessage(content=system_prompt),
                HumanMessage(content=query)
            ],
            temperature=0.0,
            response_format={"type": "json_object"}
        )
        
        try:
            response = self.provider_manager.generate(request)
            content = response.content.strip()
            if content.startswith("```json"): content = content[7:-3]
            elif content.startswith("```"): content = content[3:-3]
            
            data = json.loads(content)
            
            return {
                "intent": data.get("intent", "GENERAL"),
                "service": data.get("service", "NONE"),
                "language": detected_language,
                "original_query": query
            }
        except Exception as e:
            logger.error(f"Failed to normalize query: {e}")
            return {
                "intent": "GENERAL",
                "service": "NONE",
                "language": detected_language,
                "original_query": query
            }
