// Зеркало курс-гейта RPC `medbiohim_start_test_attempt` в чистом виде.
//
// Правило (database/migrations/20261220draft_fix_start_test_attempt.sql, применено
// 21.12.2026, У-032-BLOCKER):
//   403 INVALID_SUBJECT_CONTEXT, если у предмета и группы задан course_number,
//   предмет относится к БУДУЩЕМУ курсу (subject.course_number > group.course_number),
//   и у группы нет активного занятия по этому предмету. Дисциплины своего и уже
//   пройденного курса (<=) старт не блокируют.
// NULL course_number в любом из двух мест правило пропускает — это встроенная
// семантика «предмет вне курсовой сетки», а не обход проверки.
//
// Функция нужна, чтобы до посева посчитать «кто вообще сможет начать тест»
// и не публиковать карточки без аудитории.

export function courseGate({ subjectCourse, groupCourse, hasScheduledEntry }) {
  if (subjectCourse === null || subjectCourse === undefined) return { allowed: true, reason: "subject-course-unknown" };
  if (groupCourse === null || groupCourse === undefined) return { allowed: true, reason: "group-course-unknown" };
  if (Number(subjectCourse) === Number(groupCourse)) return { allowed: true, reason: "same-course" };
  if (Number(subjectCourse) < Number(groupCourse)) return { allowed: true, reason: "past-course" };
  if (hasScheduledEntry) return { allowed: true, reason: "scheduled-for-group" };
  return { allowed: false, reason: "course-mismatch" };
}

/**
 * Матрица «банк × активная группа».
 * subjects: [{bank, slug, courseNumber}]
 * groups:   [{id, name, code, courseNumber, members}]
 * scheduled: Set ключей `${groupId}:${slug}` — активные занятия группы по предмету.
 */
export function audienceMatrix({ subjects, groups, scheduled = new Set() }) {
  const rows = [];
  for (const subject of subjects) {
    for (const group of groups) {
      const decision = courseGate({
        subjectCourse: subject.courseNumber,
        groupCourse: group.courseNumber,
        hasScheduledEntry: scheduled.has(`${group.id}:${subject.slug}`),
      });
      rows.push({
        bank: subject.bank,
        slug: subject.slug,
        subjectCourse: subject.courseNumber,
        groupId: group.id,
        groupCode: group.code,
        groupCourse: group.courseNumber,
        members: group.members ?? 0,
        allowed: decision.allowed,
        reason: decision.reason,
      });
    }
  }
  return rows;
}

/**
 * Итог по банку: сколько активных студентов вообще могут начать его тест.
 * Банк без аудитории публиковать нельзя — карточка будет видна, а старт 403.
 */
export function audienceSummary(rows) {
  const byBank = new Map();
  for (const row of rows) {
    const item = byBank.get(row.bank) || { bank: row.bank, groups: 0, allowedGroups: 0, students: 0, allowedStudents: 0, blocking: [] };
    item.groups += 1;
    if (row.allowed) {
      item.allowedGroups += 1;
      item.allowedStudents += row.members;
    }
    item.students += row.members;
    if (!row.allowed) item.blocking.push(`${row.groupCode}(${row.subjectCourse}≠${row.groupCourse})`);
    byBank.set(row.bank, item);
  }
  return [...byBank.values()];
}
