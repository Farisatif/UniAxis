export type DuplicateEntityType = "student" | "instructor";

export type DuplicateConfidence = "confirmed" | "suspected";

export type DuplicateMatchReason =
  "exact_id" | "name_and_dob" | "email_with_name_variation" | "phone_with_name_variation";

export type ResolutionAction = "merge" | "skip" | "keep";

export interface DuplicateRecordCandidate {
  id: string;
  entityType: DuplicateEntityType;
  /** الرقم الجامعي أو الرقم الوظيفي */
  identifier: string;
  fullName: string;
  dateOfBirth?: string;
  email?: string;
  phone?: string;
  /** البيانات المرتبطة للحفاظ عليها عند الدمج (حضور، نتائج، طلبات) */
  related?: {
    attendanceIds?: string[];
    gradeIds?: string[];
    requestIds?: string[];
  };
}

export interface DuplicateMatch {
  confidence: DuplicateConfidence;
  reason: DuplicateMatchReason;
  matchedField: "identifier" | "fullName+dateOfBirth" | "email" | "phone";
  incoming: DuplicateRecordCandidate;
  existing: DuplicateRecordCandidate;
}

export interface ImportDuplicateCheckResult {
  allowedToImport: DuplicateRecordCandidate[];
  blockedConfirmed: DuplicateMatch[];
  flaggedSuspected: DuplicateMatch[];
}

export interface DuplicateGroup {
  groupId: string;
  entityType: DuplicateEntityType;
  confidence: DuplicateConfidence;
  reasons: DuplicateMatchReason[];
  records: DuplicateRecordCandidate[];
}

export interface ResolutionDecisionInput {
  groupId: string;
  action: ResolutionAction;
  primaryRecordId: string;
  secondaryRecordIds: string[];
  decidedBy: string;
  decidedAt?: string;
  notes?: string;
}

export interface DuplicateAuditLogEntry {
  logId: string;
  groupId: string;
  action: ResolutionAction;
  primaryRecordId: string;
  affectedRecordIds: string[];
  decidedBy: string;
  decidedAt: string;
  notes?: string;
  mergedRelatedCounts?: {
    attendance: number;
    grades: number;
    requests: number;
  };
}

export interface MergeResolutionResult {
  primaryRecord: DuplicateRecordCandidate;
  mergedIntoPrimaryIds: string[];
  auditEntry: DuplicateAuditLogEntry;
}

function normalizeText(value?: string): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizePhone(value?: string): string {
  return (value ?? "").replace(/\D+/g, "");
}

function normalizeId(value?: string): string {
  return (value ?? "").trim().toUpperCase();
}

/**
 * مقارنة سجلين وتحديد ما إذا كان بينهما تكرار مؤكد أو مشتبه.
 * قاعدة مهمة: تشابه الاسم وحده بدون مؤشر إضافي لا يُعد تكراراً.
 */
export function compareRecords(
  incoming: DuplicateRecordCandidate,
  existing: DuplicateRecordCandidate,
): DuplicateMatch | null {
  if (incoming.entityType !== existing.entityType) {
    return null;
  }

  // 1) تكرار مؤكد: تطابق الرقم الجامعي أو الرقم الوظيفي تماماً
  const idA = normalizeId(incoming.identifier);
  const idB = normalizeId(existing.identifier);
  if (idA && idB && idA === idB) {
    return {
      confidence: "confirmed",
      reason: "exact_id",
      matchedField: "identifier",
      incoming,
      existing,
    };
  }

  const nameA = normalizeText(incoming.fullName);
  const nameB = normalizeText(existing.fullName);
  const dobA = (incoming.dateOfBirth ?? "").trim();
  const dobB = (existing.dateOfBirth ?? "").trim();
  const emailA = normalizeText(incoming.email);
  const emailB = normalizeText(existing.email);
  const phoneA = normalizePhone(incoming.phone);
  const phoneB = normalizePhone(existing.phone);

  // 2) تكرار مشتبه: تطابق الاسم الكامل مع تاريخ الميلاد
  if (nameA && nameB && dobA && dobB && nameA === nameB && dobA === dobB) {
    return {
      confidence: "suspected",
      reason: "name_and_dob",
      matchedField: "fullName+dateOfBirth",
      incoming,
      existing,
    };
  }

  // 3) تكرار مشتبه: تطابق البريد الإلكتروني مع اسم مختلف قليلاً
  if (emailA && emailB && emailA === emailB) {
    return {
      confidence: "suspected",
      reason: "email_with_name_variation",
      matchedField: "email",
      incoming,
      existing,
    };
  }

  // 4) تكرار مشتبه: تطابق رقم الهاتف مع اسم مختلف قليلاً
  if (phoneA && phoneB && phoneA === phoneB) {
    return {
      confidence: "suspected",
      reason: "phone_with_name_variation",
      matchedField: "phone",
      incoming,
      existing,
    };
  }

  // تشابه الأسماء وحده لا يعد تكراراً
  return null;
}

/**
 * فحص صفوف ملف الاستيراد مقابل السجلات الموجودة في قاعدة البيانات
 * ومقابل الصفوف السابقة في نفس الملف.
 * - المؤكد: يُوقف إدخاله.
 * - المشتبه: يُعلّم للمراجعة في تقرير الاستيراد.
 */
export function checkDuplicatesForImport(
  incomingRows: DuplicateRecordCandidate[],
  existingRecords: DuplicateRecordCandidate[],
): ImportDuplicateCheckResult {
  const allowedToImport: DuplicateRecordCandidate[] = [];
  const blockedConfirmed: DuplicateMatch[] = [];
  const flaggedSuspected: DuplicateMatch[] = [];
  const seenInFile: DuplicateRecordCandidate[] = [];

  for (const row of incomingRows) {
    const pool = [...existingRecords, ...seenInFile];
    let confirmedMatch: DuplicateMatch | null = null;
    const suspectedMatches: DuplicateMatch[] = [];

    for (const candidate of pool) {
      const match = compareRecords(row, candidate);
      if (!match) continue;
      if (match.confidence === "confirmed") {
        confirmedMatch = match;
        break;
      }
      suspectedMatches.push(match);
    }

    if (confirmedMatch) {
      blockedConfirmed.push(confirmedMatch);
    } else {
      if (suspectedMatches.length > 0) {
        flaggedSuspected.push(...suspectedMatches);
      }
      allowedToImport.push(row);
    }

    seenInFile.push(row);
  }

  return {
    allowedToImport,
    blockedConfirmed,
    flaggedSuspected,
  };
}

/**
 * فحص البيانات القائمة في قاعدة البيانات وتجميع المجموعات المكررة جنبًا إلى جنب.
 */
export function scanExistingDuplicates(records: DuplicateRecordCandidate[]): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const visitedPairs = new Set<string>();
  let groupCounter = 1;

  for (let i = 0; i < records.length; i++) {
    const base = records[i];
    const matchedRecords: DuplicateRecordCandidate[] = [];
    const reasons = new Set<DuplicateMatchReason>();
    let confidence: DuplicateConfidence = "suspected";

    for (let j = i + 1; j < records.length; j++) {
      const other = records[j];
      const pairKey = [base.id, other.id].sort().join("::");
      if (visitedPairs.has(pairKey)) continue;

      const match = compareRecords(base, other);
      if (!match) continue;

      visitedPairs.add(pairKey);
      matchedRecords.push(other);
      reasons.add(match.reason);
      if (match.confidence === "confirmed") {
        confidence = "confirmed";
      }
    }

    if (matchedRecords.length > 0) {
      groups.push({
        groupId: `DUP-${String(groupCounter++).padStart(4, "0")}`,
        entityType: base.entityType,
        confidence,
        reasons: Array.from(reasons),
        records: [base, ...matchedRecords],
      });
    }
  }

  return groups;
}

/**
 * تنفيذ قرار المشغل (دمج، تخطي، إبقاء) مع توثيق إلزامي في سجل النظام.
 * لا يُنفذ أي حذف أو دمج تلقائي بدون هوية المشغل.
 */
export function resolveDuplicateGroup(
  recordsById: Record<string, DuplicateRecordCandidate>,
  decision: ResolutionDecisionInput,
): MergeResolutionResult {
  if (!decision.decidedBy || !decision.decidedBy.trim()) {
    throw new Error("Operator identity (decidedBy) is required to resolve duplicates.");
  }

  const primary = recordsById[decision.primaryRecordId];
  if (!primary) {
    throw new Error(`Primary record not found: ${decision.primaryRecordId}`);
  }

  const decidedAt = decision.decidedAt ?? new Date().toISOString();
  const attendanceSet = new Set<string>(primary.related?.attendanceIds ?? []);
  const gradeSet = new Set<string>(primary.related?.gradeIds ?? []);
  const requestSet = new Set<string>(primary.related?.requestIds ?? []);

  const affectedIds = [primary.id, ...decision.secondaryRecordIds];

  if (decision.action === "merge") {
    for (const secId of decision.secondaryRecordIds) {
      const sec = recordsById[secId];
      if (!sec) continue;
      for (const a of sec.related?.attendanceIds ?? []) attendanceSet.add(a);
      for (const g of sec.related?.gradeIds ?? []) gradeSet.add(g);
      for (const r of sec.related?.requestIds ?? []) requestSet.add(r);
    }
  }

  const mergedPrimary: DuplicateRecordCandidate =
    decision.action === "merge"
      ? {
          ...primary,
          related: {
            attendanceIds: Array.from(attendanceSet),
            gradeIds: Array.from(gradeSet),
            requestIds: Array.from(requestSet),
          },
        }
      : primary;

  const auditEntry: DuplicateAuditLogEntry = {
    logId: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    groupId: decision.groupId,
    action: decision.action,
    primaryRecordId: primary.id,
    affectedRecordIds: affectedIds,
    decidedBy: decision.decidedBy.trim(),
    decidedAt,
    notes: decision.notes,
    mergedRelatedCounts:
      decision.action === "merge"
        ? {
            attendance: attendanceSet.size,
            grades: gradeSet.size,
            requests: requestSet.size,
          }
        : undefined,
  };

  return {
    primaryRecord: mergedPrimary,
    mergedIntoPrimaryIds: decision.action === "merge" ? decision.secondaryRecordIds : [],
    auditEntry,
  };
}
