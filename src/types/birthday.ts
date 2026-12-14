export const RELATIONSHIP_OPTIONS = [
  'Friend',
  'Best Friend',
  'Brother',
  'Sister',
  'Father',
  'Mother',
  'Cousin',
  'Relative',
  'Other',
] as const;

export type RelationshipOption = (typeof RELATIONSHIP_OPTIONS)[number];

export const REMINDER_SCHEDULE_OPTIONS = [
  { id: 'on_birthday', label: 'On Birthday' },
  { id: '1_day_before', label: '1 Day Before' },
  { id: '3_days_before', label: '3 Days Before' },
  { id: '7_days_before', label: '7 Days Before' },
  { id: 'custom', label: 'Custom Date & Time' },
] as const;

export type ReminderScheduleType = (typeof REMINDER_SCHEDULE_OPTIONS)[number]['id'];

export interface BirthdayProfile {
  id: string;
  ownerId: string;
  fullName: string;
  nickname: string;
  dateOfBirth: string; // YYYY-MM-DD or --MM-DD
  birthMonth: number; // 1-12
  birthDay: number; // 1-31
  birthYear: number; // 0 if unknown, else 1900-2100
  mobileNumber: string;
  relationship: RelationshipOption;
  notes: string;
  reminderTime: string; // HH:MM
  reminderSchedules: ReminderScheduleType[];
  customReminderDateTime: string; // YYYY-MM-DDTHH:MM or ''
  hasLocalPhoto: boolean;
  ringtoneId: string; // '' if default chime
  ringtoneName: string; // display name or 'Default Celebration Chime'
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserPreferences {
  uid: string;
  displayName: string;
  email: string;
  theme: 'light' | 'dark';
  defaultReminderTime: string;
  defaultReminderOffsets: ReminderScheduleType[];
  soundEnabled: boolean;
}

export interface StoredPhotoRecord {
  birthdayId: string;
  ownerId: string;
  mimeType: string;
  fileName: string;
  blob: Blob;
  updatedAt: number;
}

export interface StoredRingtoneRecord {
  ringtoneId: string;
  birthdayId: string;
  ownerId: string;
  mimeType: string;
  fileName: string;
  size: number;
  blob: Blob;
  updatedAt: number;
}

export interface ActiveReminderAlert {
  dedupKey: string;
  birthday: BirthdayProfile;
  scheduleType: ReminderScheduleType;
  triggerLabel: string;
  triggeredAt: number;
}
