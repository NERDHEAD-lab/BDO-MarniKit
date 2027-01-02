!cd "${MK_TEMPLATES}"
!define MK_RETRY_INCLUDED

; Keep the stock registry lookup, /KEEP_APP_DATA, fallback and manual retry.
; Count the duration of each ExecWait, without ever terminating an uninstaller.
!macro mkRetry
  System::Call 'kernel32::GetTickCount() i.R6'
  IntOp $R6 $R6 - $R5
  ${If} $R6 < 30000
    IntOp $R6 30000 - $R6
    ${If} $R6 > 2000
      StrCpy $R6 2000
    ${EndIf}
    Sleep $R6
    System::Call 'kernel32::GetTickCount() i.R6'
    IntOp $R6 $R6 - $R5
    ${If} $R6 < 30000
      Goto OneMoreAttempt
    ${EndIf}
  ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY OneMoreAttempt
  SetErrorLevel 2
  Quit
!macroend

!tempfile MK_UTIL
!system 'node "${PROJECT_DIR}\scripts\prepare-install-util.mjs" "${MK_UTIL}"' = 0
!include /CHARSET=UTF8 "${MK_UTIL}"
!delfile "${MK_UTIL}"
