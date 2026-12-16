import { describe, it, expect } from 'vitest';
import { alarmTriggerFs } from "../src/lib/ics-alarm.ts";
import { buildCalendar } from "../src/lib/calendar-feed.ts";

describe('alarmTriggerFs', () => {
  it('returns -P1D for lesson types', () => {
    expect(alarmTriggerFs('Занятие')).toBe('-P1D');
    expect(alarmTriggerFs('lesson')).toBe('-P1D');
  });
  it('returns -P3D for exam/credit types', () => {
    expect(alarmTriggerFs('Экзамен')).toBe('-P3D');
    expect(alarmTriggerFs('credit')).toBe('-P3D');
  });
  it('handles machine keys from schedule_entries.type', () => {
    // Ключи из базы (TYPE_LABELS в src/components/schedule/utils.ts)
    expect(alarmTriggerFs('lecture')).toBe('-P1D');
    expect(alarmTriggerFs('practice')).toBe('-P1D');
    expect(alarmTriggerFs('laboratory')).toBe('-P1D');
    expect(alarmTriggerFs('seminar')).toBe('-P1D');
    expect(alarmTriggerFs('consultation')).toBe('-P1D');
    expect(alarmTriggerFs('other')).toBe('-P1D');
    expect(alarmTriggerFs('exam')).toBe('-P3D');
  });
  it('handles russian labels as free text', () => {
    expect(alarmTriggerFs('Лекция')).toBe('-P1D');
    expect(alarmTriggerFs('Практика')).toBe('-P1D');
    expect(alarmTriggerFs('Лабораторная')).toBe('-P1D');
    expect(alarmTriggerFs('Семинар')).toBe('-P1D');
    expect(alarmTriggerFs('Консультация')).toBe('-P1D');
    expect(alarmTriggerFs('Зачёт')).toBe('-P3D');
  });
  it('returns null for unknown', () => {
    expect(alarmTriggerFs('Событие')).toBeNull();
    expect(alarmTriggerFs(null)).toBeNull();
    expect(alarmTriggerFs('')).toBeNull();
    expect(alarmTriggerFs('   ')).toBeNull();
  });
});

describe('buildCalendar includes VALARM', () => {
  const entries = [
    {
      id: '1',
      date: '2024-01-01',
      start_time: '10:00',
      end_time: '11:00',
      subject_name: 'Математика',
      type: 'Занятие',
    } as any,
    {
      id: '2',
      date: '2024-01-02',
      start_time: '12:00',
      end_time: '13:00',
      subject_name: 'Физика',
      type: 'Экзамен',
    } as any,
  ];
  const ics = buildCalendar(entries, { calendarName: 'Тест' });
  it('contains VALARM for lesson with -P1D', () => {
    expect(ics).toContain('TRIGGER:-P1D');
  });
  it('contains VALARM for exam with -P3D', () => {
    expect(ics).toContain('TRIGGER:-P3D');
  });
  it('VALARM block is well-formed with ACTION and DESCRIPTION', () => {
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('ACTION:DISPLAY');
    expect(ics).toContain('DESCRIPTION:Напоминание: Занятие');
    expect(ics).toContain('DESCRIPTION:Напоминание: Экзамен');
    expect(ics).toContain('END:VALARM');
    // VALARM вложен внутрь VEVENT
    const event1 = ics.slice(ics.indexOf('BEGIN:VEVENT'), ics.indexOf('END:VEVENT'));
    expect(event1).toContain('BEGIN:VALARM');
    expect(event1).toContain('TRIGGER:-P1D');
    expect(event1).toContain('ACTION:DISPLAY');
    expect(event1).toContain('END:VALARM');
    const event2 = ics.slice(ics.lastIndexOf('BEGIN:VEVENT'), ics.lastIndexOf('END:VEVENT'));
    expect(event2).toContain('TRIGGER:-P3D');
  });
  it('machine keys produce the same alarms as russian labels', () => {
    const icsKeys = buildCalendar(
      [
        { id: 'k1', date: '2024-01-01', start_time: '10:00', end_time: '11:00', subject_name: 'Анатомия', type: 'other' },
        { id: 'k2', date: '2024-01-02', start_time: '12:00', end_time: '13:00', subject_name: 'Гистология', type: 'exam' },
      ] as any,
      { calendarName: 'Тест' }
    );
    expect(icsKeys).toContain('TRIGGER:-P1D');
    expect(icsKeys).toContain('TRIGGER:-P3D');
    expect(icsKeys).toContain('DESCRIPTION:Напоминание: Занятие');
    expect(icsKeys).toContain('DESCRIPTION:Напоминание: Экзамен');
  });
  it('events without a matching type get no VALARM', () => {
    const icsNone = buildCalendar(
      [
        { id: 'n1', date: '2024-01-01', start_time: '10:00', end_time: '11:00', subject_name: 'Библиотека', type: 'вне сетки' },
      ] as any,
      { calendarName: 'Тест' }
    );
    expect(icsNone).not.toContain('BEGIN:VALARM');
  });
  it('ics lines are CRLF and folded at 75 octets', () => {
    expect(ics).toContain('\r\n');
    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
  });
});
