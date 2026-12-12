import type { ReactNode } from 'react'
import { PreferencesProvider } from '../components/preferences'
import { DialogsProvider, ToastProvider } from '../components/ui'
import { NoteComposerProvider } from '../components/compose'
import { DriveAutoBackup } from '../features/drive'

/** Global providers: preferences (theme/scale) > toasts > confirm/prompt dialogs. Must be inside the Router. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <PreferencesProvider>
      <ToastProvider>
        <DialogsProvider>
          <NoteComposerProvider>{children}</NoteComposerProvider>
          <DriveAutoBackup />
        </DialogsProvider>
      </ToastProvider>
    </PreferencesProvider>
  )
}
