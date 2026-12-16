/**
 * Server-side, source-gated answers from the CURRENT barangay database.
 *
 * The only legal authorities are staff-published policies and properly
 * provenance-verified documents. GENERAL knowledge chunks may contain
 * unverified fees/contact details and must never become a legal source.
 * Document-service entries are shown separately as application guidance.
 */
export type PolicyScope = "tandang_sora_butuan" | "butuan_city";
export type Language = "tgl" | "ceb" | "en";

type RegistryPolicy = {
  policy_number: string | null;
  title: string | null;
  description: string | null;
  full_text: string | null;
  enacted_by: string | null;
  jurisdiction_scope: string | null;
  source_reference: string | null;
};
type PublishedBarangayPolicy = {
  id: string;
  title: string | null;
  category: string | null;
  description: string | null;
  content: string | null;
};
type Service = { name: string; description: string | null; requirements_json: unknown };
type VerifiedLegalSource = {
  title: string;
  source_url: string;
  jurisdiction_scope: string;
  authority: string;
  summary: string;
  keywords: unknown;
  status: string;
  verified_at: string | null;
};

type GroundedItem = { title: string; citation: string; body: string; scope: string; searchable: string };

const STOPWORDS = new Set([
  "ano", "ang", "mga", "nang", "ng", "sa", "may", "para", "tungkol",
  "paano", "pano", "yong", "iyong", "aking", "anong", "lang", "ba",
  "what", "which", "does", "are", "our", "the", "and", "about", "there",
  "barangay", "brgy", "butuan", "city", "tandang", "sora", "poblacion",
  "policy", "policies", "policys", "polisiya", "ordinance", "ordinances",
  "ordinansa", "ordinansiya", "batas", "rules", "rule", "patakaran",
  "balaod", "regulation", "regulasyon", "listahan", "lahat", "available",
  "document", "documents", "service", "services", "serbisyo", "dokumento",
  "requirements", "requirement", "rekisitos", "kailangan", "kinahanglan",
  "need", "apply", "application", "kuha", "kumuha", "request", "mag",
  "yung", "meron", "laman", "namin", "natin", "atin", "doon", "rito",
  "pambansang", "national", "philippine", "pilipinas", "bansa", "batasan",
  "regarding", "law", "laws", "legal", "gusto", "malaman", "list", "available", "nandoon",
  "hey", "hello", "could", "give", "tell", "show", "please", "kayo", "ate", "ako", "aking", "mo", "naman", "din", "na", "sige",
]);

function republicActNumbers(value: string): string[] {
  return [...new Set(Array.from(value.matchAll(/\b(?:r\s*\.?\s*a\s*\.?|republic\s+act)\s*(?:no\.?\s*)?(\d{3,6})\b/gi), match => match[1]))];
}

function historicalActNumbers(value: string): string[] {
  const remaining = value.replace(/\brepublic\s+act\s*(?:no\.?\s*)?\d{3,6}\b/gi," ");
  return [...new Set(Array.from(remaining.matchAll(/\bact\s*(?:no\.?\s*)?(\d{3,6})\b/gi),m=>m[1]))];
}
function resolutionNumbers(value: string): string[] {
  return [...new Set(Array.from(value.matchAll(/\bresolution\s*(?:no\.?\s*)?(\d{1,3})\s*[-–—]\s*(\d{1,4})\s*[-–—]\s*(\d{4})\b/gi),m=>m[1]+"-"+m[2]+"-"+m[3]))];
}
export function hasExactLegalReference(message: string): boolean {
  return historicalActNumbers(message).length>0 || resolutionNumbers(message).length>0 ||
    republicActNumbers(message).length>0 || ordinanceNumbers(message).length>0;
}
export function ordinanceNumbers(message: string): string[] {
  return [...new Set(Array.from(message.matchAll(/\b(\d{4})\s*[-–—]\s*(\d{4})\b/g), m => m[1]+"-"+m[2]))];
}

export function normalizePolicyQuestion(message: string): string {
  // Only known whole-word typos; never fuzzy-match personal names or numbers.
  return message.normalize("NFKC").replace(/\b(?:ordinace|ordiance|ordinence|ordinnance)\b/gi,"ordinance")
    .replace(/\bordinaces\b/gi,"ordinances").replace(/\bwaht\b/gi,"what");
}

export function isExplicitOrdinanceQuestion(message: string): boolean {
  return /\b(?:ordinances?|ordinansa|ordinansiya)\b/i.test(normalizePolicyQuestion(message));
}

export function publicPolicyAuditQuestion(original: string, resolved: string): string {
  // Exact public, low-risk query grammar only. Never store free-form resident incidents or identifiers.
  const raw = original.trim();
  const normalized = normalizePolicyQuestion(raw).toLowerCase();
  const words = normalized.replace(/\b\d{4}\s*[-–—]\s*\d{4}\b/g," ").replace(/\b(?:ra|republic act)\s*(?:no\.?\s*)?\d{3,6}\b/g,"ra");
  const allowed = /^(?:\s|[?.,!]|\b(?:what|is|the|are|of|in|about|explain|list|show|me|please|tell|which|ordinance|ordinances|ordinansa|ordinansiya|butuan|city|barangay|tandang|sora|policy|policies|law|laws|ra|ano|ang|mga|ng|sa|unsa|unsay|naa|pasabot|aning|anin|balaod|batas|po|no)\b)+$/i;
  if (raw.length <= 180 && /^[\p{L}\p{N}\s?.,!–—-]+$/u.test(raw) && isExplicitOrdinanceQuestion(normalized) && allowed.test(words)) return raw;
  if (raw.length <= 180 && /^(?:(?:what\s+is|explain|tell\s+me\s+about|unsa\s+ang|unsay\s+pasabot\s+sa|ano\s+ang)\s+)?act\s*(?:no\.?\s*)?\d{3,6}(?:\s+article\s+\d{1,4})?[?!.]*$/i.test(normalized)) return raw;
  // Only a server-resolved, fixed-format follow-up may preserve its ordinance number.
  if (/^Explain Butuan Ordinance \d{4}-\d{4}$/i.test(resolved) && /^(?:unsay naa ana|unsa na|what is that|explain that|ano iyon|ano yan)[?!.\s]*$/i.test(raw)) {
    return "POLICY_QUERY:" + ordinanceNumbers(resolved)[0];
  }
  return "POLICY_QUERY:general";
}

export function isPolicyQuestion(message: string): boolean {
  message = normalizePolicyQuestion(message);
  return hasExactLegalReference(message) || /(?:^|[^a-z])(?:polic(?:y|ies|ys)|polisiya|ordinance|ordinances|ordinansa|ordinansiya|patakaran|batas|balaod|lagda|curfew|multa|fine|penalty|penalties|noise|karaoke|regulation|regulasyon|zoning|sanitation|solid waste|basura|garbage|smoking|traffic rule|resolution|reklamo|magreklamo|sumbong|kapitbahay|away|gulo|pananakit|nananakit|sinasaktan|sinaktan|binubugbog|bugbog|saktan|pananakot|pinagbabantaan|abuso|abuse|harass(?:ment)?|bastos|threat|banta|marital|asawa|protection order|evacuation|bagyo|baha|disaster|data privacy|jobseeker|job seeker|first time job|senior citizen|pwd|child abuse|bata|bullying|diskriminasyon|discrimination|labor rights)(?:$|[^a-z])/i.test(message);
}

function isPersonalSafetyDisclosure(message: string): boolean {
  // Situation detection only. Law numbers and remedies still come from live records.
  const harm = /\b(?:sinasaktan|sinaktan|binubugbog|sinusuntok|nananakit|pinagbabantaan|abuso|abuse|hurting|beating|hitting|threatening)\b/i;
  const selfOrFamily = /\b(?:ako|aking|akin|ko|kami|namin|asawa|anak|partner|me|my|mine|us|mother|daughter)\b/i;
  return harm.test(message) && selfOrFamily.test(message);
}

export function isServiceInformationQuestion(message: string): boolean {
  return /(?:^|[^a-z])(?:serbisyo|services?|dokumento|documents?|requirements?|rekisitos|kinahanglan|kailangan|paano|pagkuha|how to apply|barangay id|resident id|resident certificate|good moral|jobseeker|solo parent|low income|fencing|construction clearance|late registration|civil registry)(?:$|[^a-z])/i.test(message);
}

export function isWrongBarangayQuestion(message: string): boolean {
  return /quezon\s+city|district\s*6\b|novaliches/i.test(message);
}

function significantTerms(message: string): string[] {
  return [...new Set(message.toLowerCase().normalize("NFKC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= 4 && !STOPWORDS.has(word)))].slice(0, 14);
}

function excerpt(text: string, terms: string[], max = 700): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const lower = clean.toLocaleLowerCase();
  const offsets = terms.map(t => lower.indexOf(t)).filter(x => x >= 0);
  const start = offsets.length ? Math.max(0, Math.min(...offsets) - 130) : 0;
  return (start ? "…" : "") + clean.slice(start, start + max) +
    (clean.length > start + max ? "…" : "");
}

function safeText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

async function loadServiceCatalog(supabase: any): Promise<Service[] | null> {
  const { data, error } = await supabase.from("document_types")
    .select("name,description,requirements_json").limit(50);
  if (error || !Array.isArray(data)) return null;
  return data.filter((service: Service) => safeText(service.name).length > 0);
}

function relevantServices(services: Service[], terms: string[]): Service[] {
  if (!terms.length) return services.slice(0, 20);
  // Prefer the best matching title. A query for Certificate of Indigency
  // must not return Certificate of Residency just because both share "Certificate".
  const ranked = services.map(service => ({
    service,
    score: terms.filter(term => safeText(service.name).toLowerCase().includes(term)).length,
  })).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
  const best = ranked[0]?.score ?? 0;
  return ranked.length ? ranked.filter(item => item.score === best).slice(0, 8).map(item => item.service) : services.slice(0, 20);
}

function serviceBlock(service: Service, lang: Language): string {
  const requirements = Array.isArray(service.requirements_json)
    ? service.requirements_json.filter((v: unknown) => typeof v === "string")
      .map((v: string) => safeText(v)).filter(Boolean).slice(0, 12)
    : [];
  const title = safeText(service.name);
  const description = safeText(service.description).slice(0, 500);
  const reqLabel = lang === "en" ? "Requirements listed in the service catalog" :
    lang === "ceb" ? "Mga rekisitos sa service catalog" : "Mga requirement sa service catalog";
  return title + (description ? "\n" + description : "") +
    (requirements.length ? "\n" + reqLabel + ": " + requirements.join("; ") : "");
}

function serviceNote(language: Language): string {
  if (language === "en") return "These are current service-catalog entries, NOT ordinances. You can request a listed document in Ate Sora's form; staff review follows submission. Confirm fees and schedules with staff.";
  if (language === "ceb") return "Kini mga impormasyon sa service catalog, DILI mga ordinansa. Mahimo kang mag-apply dinhi sa Ate Sora; repasohon sa staff ang request. Kumpirmaha sa barangay ang bayad ug iskedyul.";
  return "Mga impormasyon ito mula sa service catalog, HINDI mga ordinansa. Maaari kang mag-request gamit ang form sa Ate Sora; rerepasuhin ito ng staff. Kumpirmahin sa barangay ang bayad at schedule.";
}

export async function getVerifiedServiceAnswer(
  supabase: any, message: string, language: Language
) {
  const services = await loadServiceCatalog(supabase);
  if (!services) return null;
  const terms = significantTerms(message);
  const matched = relevantServices(services, terms);
  if (!matched.length) return null;
  const intro = language === "en" ? "From the live barangay document-service catalog:" :
    language === "ceb" ? "Gikan sa kasamtangang barangay document-service catalog:" :
    "Mula sa kasalukuyang barangay document-service catalog:";
  return {
    answer: intro + "\n\n" + matched.map(s => serviceBlock(s, language)).join("\n\n") +
      "\n\n" + serviceNote(language),
    citations: matched.map(s => "Barangay document-service catalog: " + safeText(s.name)),
    context_used: true,
    flagged: false,
  };
}

export async function getVerifiedPolicyAnswer(
  supabase: any, message: string, language: Language
) {
  message = normalizePolicyQuestion(message);
  const localityLabel = "Barangay Tandang Sora (Poblacion), Butuan City";
  if (isWrongBarangayQuestion(message)) {
    const answer = language === "en"
      ? "This portal serves " + localityLabel + ", not Tandang Sora in Quezon City. Another barangay's policies cannot be described as local rules here."
      : "Ang portal na ito ay para sa " + localityLabel + ", hindi sa Tandang Sora, Quezon City. Hindi ko ituturing na lokal na ordinansa rito ang ibang barangay.";
    return { answer, citations: [] as string[], context_used: false, flagged: true };
  }

  const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [official, barangay, knowledge, services] = await Promise.all([
    supabase.from("policies")
      .select("policy_number,title,full_text,description,enacted_by,jurisdiction_scope,source_reference")
      .eq("status", "Active")
      .in("jurisdiction_scope", ["tandang_sora_butuan", "butuan_city"])
      .or("effective_date.is.null,effective_date.lte." + today)
      .or("expiry_date.is.null,expiry_date.gte." + today)
      .limit(100),
    supabase.from("barangay_policies")
      .select("id,title,category,description,content")
      .eq("status", "Published")
      .or("effective_date.is.null,effective_date.lte." + today)
      .or("expiration_date.is.null,expiration_date.gte." + today)
      .limit(100),
    // Raw knowledge_chunks are intentionally private, even for residents.
    // Use the separately reviewed, RLS-protected published legal catalog.
    supabase.from("verified_legal_sources")
      .select("title,source_url,jurisdiction_scope,authority,summary,keywords,status,verified_at")
      .eq("status", "Published")
      .not("verified_at", "is", null)
      .limit(100),
    loadServiceCatalog(supabase),
  ]);

  const items: GroundedItem[] = [];
  if (!official.error && Array.isArray(official.data)) {
    for (const row of official.data as RegistryPolicy[]) {
      if (!safeText(row.source_reference) || safeText(row.source_reference).length < 12 ||
          !safeText(row.policy_number) || !safeText(row.enacted_by) ||
          safeText(row.full_text).length < 40) continue;
      const scope = row.jurisdiction_scope === "butuan_city"
        ? "Butuan City-wide; not a barangay-issued ordinance" : "Barangay Tandang Sora";
      items.push({
        title: safeText(row.title),
        citation: safeText(row.policy_number) + " — " + safeText(row.title) +
          " [" + scope + "]; Primary source: " + safeText(row.source_reference),
        body: safeText(row.full_text),
        scope,
        searchable: [row.title, row.description, row.full_text].map(safeText).join(" "),
      });
    }
  }
  if (!barangay.error && Array.isArray(barangay.data)) {
    for (const row of barangay.data as PublishedBarangayPolicy[]) {
      if (!safeText(row.title) || safeText(row.content).length < 40) continue;
      items.push({
        title: safeText(row.title),
        citation: "Published barangay policy registry: " + safeText(row.title) +
          " (record " + String(row.id) + "; category: " + safeText(row.category) + ")",
        body: safeText(row.content),
        scope: "Staff-published barangay policy; confirm ordinance number with the office",
        searchable: [row.title,row.category,row.description,row.content].map(safeText).join(" "),
      });
    }
  }
  if (!knowledge.error && Array.isArray(knowledge.data)) {
    for (const row of knowledge.data as VerifiedLegalSource[]) {
      // Defense in depth: enforce the same source gates beyond Supabase RLS.
      if (row.status !== "Published" || !row.verified_at ||
          safeText(row.summary).length < 40) continue;
      const scope = safeText(row.jurisdiction_scope);
      const source = safeText(row.source_url);
      const authority = safeText(row.authority);
      if (!["tandang_sora_butuan", "butuan_city", "philippines"].includes(scope) ||
          !["national_law", "city_code_index", "barangay_policy", "government_program", "city_service"].includes(authority)) continue;
      // A government hostname is mandatory. Do not accept lookalike domains.
      let officialUrl: URL;
      try { officialUrl = new URL(source); } catch { continue; }
      if (officialUrl.protocol !== "https:" || !/(?:^|\.)gov\.ph$/i.test(officialUrl.hostname)) continue;
      const title = safeText(row.title);
      if (!title) continue;
      const keywords = Array.isArray(row.keywords)
        ? row.keywords.filter((v): v is string => typeof v === "string").slice(0, 50) : [];
      const isNational = scope === "philippines";
      const isCityIndex = authority === "city_code_index";
      const isProgram = authority === "government_program";
      const isCityService = authority === "city_service";
      items.push({
        title,
        citation: (isProgram ? "Government assistance program: " :
          isCityService ? "Butuan City social welfare service: " :
          authority === "national_law" ? "Philippine national law: " :
          isCityIndex ? "Butuan City code index: " : "Verified barangay policy: ") +
          title + " [" + scope + "]; Official source: " + source,
        body: safeText(row.summary),
        scope: isProgram ? "Government assistance program, not a barangay ordinance"
          : isCityService ? "Butuan City social welfare service or resolution, not a barangay ordinance"
          : isNational ? "National law applicable in the Philippines, not a barangay ordinance"
          : isCityIndex ? "Butuan City-wide; index entry is not the complete ordinance"
          : "Barangay Tandang Sora",
        searchable: [title, safeText(row.summary), ...keywords].join(" "),
      });
    }
  }

  // Historical Acts and numbered resolutions are different legal namespaces.
  const historical = historicalActNumbers(message);
  const resolutions = resolutionNumbers(message);
  if ((historical.length || resolutions.length) && !isPersonalSafetyDisclosure(message)) {
    const requestedArticles = [...new Set(Array.from(message.matchAll(/\b(?:article|art\.?)\s*(\d{1,4})\b/gi),m=>m[1]))];
    const matched = items.filter(item => {
      if (historical.length && item.citation.startsWith("Philippine national law:") &&
          historical.some(n=>historicalActNumbers(item.title).includes(n))) {
        if (!requestedArticles.length) return true;
        const article = item.title.match(/\barticle\s+(\d{1,4})\b/i)?.[1];
        return !!article && requestedArticles.includes(article);
      }
      return resolutions.length>0 && item.citation.startsWith("Butuan City social welfare service:") &&
        resolutions.some(n=>resolutionNumbers(item.title).includes(n));
    });
    const missing = [
      ...historical.filter(n=>!matched.some(i=>historicalActNumbers(i.title).includes(n))).map(n=>"Act No. "+n),
      ...resolutions.filter(n=>!matched.some(i=>resolutionNumbers(i.title).includes(n))).map(n=>"Resolution "+n),
      ...requestedArticles.filter(n=>!matched.some(i=>i.title.match(/\barticle\s+(\d{1,4})\b/i)?.[1]===n)).map(n=>"Article "+n)
    ];
    const heading = language==="ceb"?"Gikan sa verified nga opisyal nga reference:":
      language==="tgl"?"Mula sa verified na opisyal na sanggunian:":"From the verified official references:";
    const caution = language==="ceb"?"Mga piniling reference kini, dili kompleto nga kopya sa balaod. Unsang probisyon ang gusto nimong masabtan?":
      language==="tgl"?"Mga piling sanggunian ito, hindi ang buong batas. Aling probisyon ang gusto mong malaman?":
      "These are selected verified references, not the complete legal text. Which provision would you like explained?";
    const unavailable = missing.length ? (language==="ceb"?"Walay verified nga reference para sa ":language==="tgl"?"Walang verified na sanggunian para sa ":"No verified reference found for ")+missing.join(", ")+ "." : "";
    return {answer:[matched.length?heading+"\n\n"+matched.map(i=>i.title+"\n"+excerpt(i.body,[],480)).join("\n\n")+"\n\n"+caution:"",unavailable].filter(Boolean).join("\n\n"),citations:matched.map(i=>i.citation),context_used:matched.length>0,flagged:missing.length>0};
  }

  // Explicit Butuan ordinance inquiries must not rank social services or national law as city ordinances.
  const cityOrdinance = isExplicitOrdinanceQuestion(message) && /\bbutuan\b/i.test(message) && !isPersonalSafetyDisclosure(message);
  if (cityOrdinance) {
    for (let i=items.length-1;i>=0;i--) if (!items[i].scope.startsWith("Butuan City-wide")) items.splice(i,1);
  }
  const requestedOrdinances = ordinanceNumbers(message);
  // Exact numbered ordinances are independent of overlapping words or service names.
  // Prefer the reviewed city-code source over duplicate local summaries.
  if (requestedOrdinances.length && !isPersonalSafetyDisclosure(message)) {
    const matches = requestedOrdinances.slice(0,5).map(number => ({
      number,
      item: items.filter(i => ordinanceNumbers(i.title).includes(number) ||
        ordinanceNumbers(i.citation.split(" — ")[0]).includes(number))
        .sort((a,b) => Number(b.citation.startsWith("Butuan City code index:")) -
          Number(a.citation.startsWith("Butuan City code index:")))[0],
    }));
    const answers = matches.map(({number,item}) => {
      if (!item) return language === "ceb" ? "Walay verified nga reference para sa Ordinance " + number + "." :
        language === "tgl" ? "Walang verified na sanggunian para sa Ordinance " + number + "." :
        "No verified reference for Ordinance " + number + ".";
      const summary = item.body.replace(/^\s*(?:[A-Z ]+SUMMARY\s*[—–-]\s*NOT THE ORIGINAL SIGNED FULL TEXT\.)\s*/,"");
      const sentences = summary.match(/[^.!?]+(?:[.!?](?=\s|$)|$)/g) ?? [];
      let brief = "";
      for (const sentence of sentences) {
        const next = (brief + " " + sentence.trim()).trim();
        if (next.length > 480 || /^(?:CITYWIDE JURISDICTION|Issuing authority|Verified public citation|REVIEW REQUIREMENT)/i.test(sentence.trim())) break;
        brief = next;
        if (brief.length >= 170) break;
      }
      const caution = language === "ceb" ? "Kini nga reference dili kapuli sa orihinal nga pinirmahang ordinansa. Tan-awa ang opisyal nga kopya para sa eksaktong probisyon." :
        language === "tgl" ? "Hindi ito kapalit ng orihinal na pirmadong ordinansa. Tingnan ang opisyal na kopya para sa eksaktong probisyon." :
        "Consult the original signed ordinance for exact provisions.";
      return item.title + (brief ? "\n" + brief : "") + "\n" + caution;
    });
    return { answer: answers.join("\n\n"), citations: matches.flatMap(({item})=>item?[item.citation]:[]),
      context_used: matches.some(({item})=>!!item), flagged: matches.some(({item})=>!item) };
  }

  const requestedActs = republicActNumbers(message);
  // Explicit act numbers must match the verified national-law title exactly.
  // Do not substitute another law or unrelated document-service entries.
  if (requestedActs.length && !isPersonalSafetyDisclosure(message)) {
    const matched = items.filter(item =>
      item.citation.startsWith("Philippine national law:") &&
      requestedActs.some(number => republicActNumbers(item.title).includes(number)));
    const missing = requestedActs.filter(number =>
      !matched.some(item => republicActNumbers(item.title).includes(number)));
    const heading = language === "en" ? "From the verified national-law registry:" :
      language === "ceb" ? "Gikan sa verified nga rehistro sa nasudnong balaod:" :
      "Mula sa verified na rehistro ng pambansang batas:";
    const unavailable = missing.length ? (language === "en" ?
      "No published, verified reference found for " : language === "ceb" ?
      "Walay nakitang published ug verified nga reference para sa " :
      "Walang nakitang published at verified na sanggunian para sa ") +
      missing.map(number => "RA " + number).join(", ") + "." : "";
    return {
      answer: [matched.length ? heading + "\n\n" + matched.map(item =>
        item.title + "\n" + excerpt(item.body, [], 1800) + "\n" + item.scope).join("\n\n") : "", unavailable].filter(Boolean).join("\n\n"),
      citations: matched.map(item => item.citation),
      context_used: matched.length > 0,
      flagged: missing.length > 0,
    };
  }
  const terms = significantTerms(message);
  // Generic "give me a policy" is an invitation to converse, not to select
  // an arbitrary law (formerly the first row, e.g. Data Privacy).
  if (!terms.length) {
    // A broad "ano ang policies ng barangay" question deserves an actual
    // list of *local* rules instead of the first five arbitrary national laws.
    // Every name/citation comes from the verified, published database.
    const barangayPolicies = items.filter(item =>
      item.scope === "Barangay Tandang Sora" ||
      item.scope.startsWith("Staff-published barangay"));
    const cityPolicies = items.filter(item =>
      item.scope.startsWith("Butuan City-wide"));
    const sortedCandidates = [...barangayPolicies, ...cityPolicies].sort((a, b) => {
      const number = (value: string) => {
        const match = value.match(/(?:Ordinance|ordinance|ORD)[^0-9]*([0-9]{4})/);
        return match ? Number(match[1]) : 0;
      };
      const isCodeIndex = (item: GroundedItem) => item.citation.startsWith("Butuan City code index:");
      return Number(b.scope === "Barangay Tandang Sora") - Number(a.scope === "Barangay Tandang Sora")
        || Number(isCodeIndex(a)) - Number(isCodeIndex(b))
        || number(b.title) - number(a.title)
        || a.title.localeCompare(b.title);
    });
    const seenKeys = new Set<string>();
    const selected: GroundedItem[] = [];
    for (const item of sortedCandidates) {
      const ordMatch = item.title.match(/\b(\d{4}-\d{4})\b/);
      const key = ordMatch ? `ord:${ordMatch[1]}` : `title:${item.title.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      selected.push(item);
      if (selected.length >= 10) break;
    }
    if (selected.length) {
      const localCount = barangayPolicies.length;
      const intro = language === "en"
        ? "Here are the verified, published local policy references that can apply in Tandang Sora:"
        : language === "ceb"
          ? "Mao ni ang verified nga mga balaod ug polisiya nga may kalabotan sa Tandang Sora:"
          : "Oo, narito ang mga verified na patakarang maaaring naaangkop sa Barangay Tandang Sora:";
      const disclosure = cityOrdinance ? (language === "ceb" ? "Kini mga ordinansa sa Butuan City, dili mga ordinansa nga gi-isyu sa barangay." : language === "tgl" ? "Mga ordinansa ito ng Butuan City, hindi mga ordinansang inilabas ng barangay." : "These are Butuan City ordinances, not barangay-issued ordinances.") : language === "en"
        ? (localCount ? "Barangay-issued rules are distinct from Butuan City ordinances."
          : "No signed, verified Tandang Sora-issued ordinance is published in the approved registry yet. The items above are BUTUAN CITY ordinances, not separate barangay laws.")
        : language === "ceb"
          ? (localCount ? "Lahi ang mga ordinansa sa barangay ug sa Butuan City."
            : "Wala pay verified nga ordinansa nga gi-isyu mismo sa Barangay Tandang Sora. Ang nasa taas mga ordinansa sa BUTUAN CITY, dili bag-ong balaod sa barangay.")
          : (localCount ? "Magkaiba ang barangay-issued ordinances at ang mga citywide na patakaran."
            : "Wala pang verified na ordinansang mismong Barangay Tandang Sora ang naglabas. Ang nasa itaas ay mga ordinansa ng BUTUAN CITY na maaaring naaangkop sa barangay, hindi bagong barangay ordinances.");
      const followup = language === "en"
        ? "Which concern should I explain, such as garbage dumping, sanitation or safety? I'll show what you can do and the official source."
        : language === "ceb"
          ? "Unsa nga problema o polisiya ang gusto nimong masabtan? Isulti lang aron matabangan tika."
          : "Anong problema o patakaran ang gusto mong malaman? Kuwento mo lang, at ipapaliwanag ko kung ano ang puwedeng gawin at saan magsumbong.";
      return {
        answer: intro + "\n\n" + selected.map((item, i) =>
          (i + 1) + ". " + item.title +
          (item.scope.startsWith("Butuan City-wide") ? " (Citywide)" : " (Barangay)")
        ).join("\n") + "\n\n" + disclosure + "\n\n" + followup,
        citations: selected.map(item => item.citation),
        context_used: true,
        flagged: false,
      };
    }
    const answer = language === "en"
      ? "I can help. No verified local ordinance is published in the approved registry yet. What concern do you have? I'll look for an official source."
      : language === "ceb"
        ? "Tabangan tika. Wala pay verified nga lokal nga ordinansa sa registry. Unsa imong kabalaka?"
        : "Oo naman, tutulungan kita. Wala pang na-verify na lokal na ordinansa sa registry. Anong problema o patakaran ang gusto mong malaman? Kuwento mo lang ang sitwasyon para mahanap natin ang tamang opisyal na sanggunian.";
    return { answer, citations: [] as string[], context_used: items.length > 0,
      flagged: items.length === 0 };
  }
  // Brief overview on mobile; residents can ask a follow-up for a specific law.
  const ranked = items.map(item => ({
    item,
    relevance: terms.filter(term => item.searchable.toLowerCase().includes(term)).length,
  })).filter(entry => !terms.length || entry.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance);
  const chosen = ranked.slice(0, 2).map(entry => entry.item);
  const serviceMatches = isServiceInformationQuestion(message) && Array.isArray(services)
    ? relevantServices(services, terms).filter(service=>terms.some(term=>safeText(service.name).toLowerCase().includes(term))) : [];
  if (isPersonalSafetyDisclosure(message) && chosen.length) {
    const relevant = chosen[0];
    // Safety-first natural language, followed by content from a published
    // government reference. No hardcoded law, fine, office address or fee.
    const opener = language === "en"
      ? "I'm sorry you're going through this. Your safety matters. If you are in immediate danger, move somewhere safe if you can and contact police or emergency services."
      : language === "ceb"
        ? "Nasubo ko sa imong giagian. Importante ang imong kaluwasan. Kung naa kay dayong hulga, adto sa luwas nga lugar kon mahimo ug pangayo dayon ug tabang sa pulis o emergency responders."
        : "Nalulungkot akong marinig na nararanasan mo ito. Mahalaga ang kaligtasan mo. Kung may agarang panganib, pumunta sa ligtas na lugar kung kaya at humingi agad ng tulong sa pulis o emergency responders.";
    const guidance = language === "en" ? "Here's what the official guidance says you can do:" :
      language === "ceb" ? "Mao ni ang mahimo nimong buhaton sumala sa opisyal nga source:" :
      "Batay sa opisyal na gabay, ito ang puwede mong gawin:";
    const question = language === "en" ? "Are you safe to talk right now? You don't need to share your address or identifying details." :
      language === "ceb" ? "Luwas ba ka nga makig-istorya karon? Dili kinahanglan ihatag ang imong adres o personal nga detalye." :
      "Ligtas ka bang makipag-usap ngayon? Hindi mo kailangang ibigay ang address o personal na detalye mo.";
    return {
      answer: opener + "\n\n" + guidance + "\n" + relevant.title + "\n" + excerpt(relevant.body, terms, 850) +
        "\n\n" + question,
      citations: [relevant.citation],
      context_used: true, flagged: false,
    };
  }

  const citations = chosen.map(item => item.citation);
  const text = chosen.map(item => excerpt(item.body, terms, 350)).join("\n\n");
  const noPolicy = official.error || barangay.error
    ? (language === "en"
      ? "The policy registry cannot be fully checked right now. I cannot confirm a local ordinance; please verify with barangay staff."
      : "Hindi ma-check nang buo ang policy registry ngayon. Hindi ko makumpirma ang lokal na ordinansa; pakiverify sa barangay.")
    : (language === "en"
      ? "No matching currently published and source-verified ordinance is available in the barangay registry. I will not invent fines or other legal rules."
      : "Wala pang matching na kasalukuyang published at source-verified na ordinansa sa barangay registry. Hindi ako mag-iimbento ng multa o ibang batas.");
  const canShowServices = !terms.length || serviceMatches.length > 0;
  const servicesSection = canShowServices && serviceMatches.length
    ? "\n\n" + (language === "en" ? "Available document services (separate from laws):" :
      "Available na document services (hiwalay sa mga batas):") +
      "\n\n" + serviceMatches.map(s => serviceBlock(s, language)).join("\n\n") +
      "\n\n" + serviceNote(language)
    : "";
  if (!chosen.length && isPersonalSafetyDisclosure(message)) {
    const immediate = language === "en"
      ? "I'm sorry this is happening. If you are in immediate danger, move to a safer place if you can and contact police or emergency responders. I can't verify a matching legal source right now, but you can ask your barangay VAW Desk or local social welfare office for help. Are you safe to talk right now?"
      : language === "ceb"
        ? "Nasubo ko sa imong giagian. Kung adunay dayong hulga, adto sa luwas nga lugar kon mahimo ug pangayo dayon ug tabang sa pulis o emergency responders. Dili ko makumpirma ang angay nga legal source karon. Luwas ba ka makig-istorya?"
        : "Nalulungkot akong marinig iyan. Kung may agarang panganib, pumunta sa ligtas na lugar kung kaya at humingi agad ng tulong sa pulis o emergency responders. Hindi ko pa ma-verify ang angkop na legal source ngayon; maaari kang lumapit sa barangay VAW Desk o local social welfare office. Ligtas ka bang makipag-usap ngayon?";
    return { answer: immediate, citations: [] as string[], context_used: false, flagged: true };
  }
  if (!chosen.length) {
    return {
      answer: noPolicy + servicesSection,
      citations: serviceMatches.map(s => "Barangay document-service catalog: " + safeText(s.name)),
      context_used: canShowServices && serviceMatches.length > 0,
      flagged: true,
    };
  }
  const matchedBarangay = chosen.some(item => item.scope.includes("Barangay Tandang Sora") ||
    item.scope.startsWith("Staff-published barangay"));
  const localDisclosure = !matchedBarangay && /barangay|brgy|tandang/i.test(message)
    ? (language === "en"
      ? "I cannot confirm a matching barangay-issued ordinance in the approved local registry. The references below may be national laws, government assistance programs or Butuan City services; they are not new barangay ordinances.\n\n"
      : "Wala pang matching na barangay-issued ordinance na verified sa approved local registry. Ang mga reference sa ibaba ay pambansang batas, government assistance programs o Butuan City services, hindi bagong barangay ordinance.\n\n")
    : "";
  return {
    answer: (language === "en" ? "I can help you figure out what to do. Based on the published source I found:\n\n" :
      language === "ceb" ? "Tabangan tika. Base sa opisyal nga reference:\n\n" :
      "Sige, tutulungan kita. Batay sa opisyal na impormasyong nakita ko:\n\n") +
      localDisclosure + text + servicesSection +
      (language === "en" ? "\n\nTell me a little more about what happened so we can work out the best next step." :
        language === "ceb" ? "\n\nUnsa pa ang nahitabo? Tabangan tika sa sunod nga lakang." :
        "\n\nGusto mo bang ikuwento nang kaunti kung ano ang nangyari para matulungan kitang piliin ang susunod na hakbang?") +
      (!terms.length ? "\n\n" + (language === "en" ? "Ask me about a specific concern to see the most relevant law and next steps." : "Ikwento ang partikular na problema para makita ang pinakaangkop na batas at susunod na hakbang.") : ""),
    citations: [...citations, ...(
      canShowServices ? serviceMatches.map(s => "Barangay document-service catalog: " + safeText(s.name)) : []
    )],
    context_used: true,
    flagged: false,
  };
}
