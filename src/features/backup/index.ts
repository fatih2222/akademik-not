export { SettingsPage } from './SettingsPage'
export { requestPersistentStorage } from './storage'

// Added with format v3 (ZIP), reminders and reference repair.
export { useBackupReminder, computeReminder, getReminderDays, setReminderDays, type BackupReminder, type ReminderDays } from './reminder'
export {
  createBackup,
  createSnapshot,
  readBackupFile,
  detectBackupContainer,
  restoreBackup,
  restoreBackupWithReport,
  mergeBackup,
  type ExportOptions,
  type ExportResult,
} from './backup'
export { BackupValidationError, backupFileName, BACKUP_FORMAT_VERSION } from './format'
export { repairReferences, type ReferenceReport } from './references'
export { ZipWriter, openZip, ZipError, crc32 } from './zip'
export { readDataStats, type DataStats } from './stats'
export { QuickBackup } from './QuickBackup'
