; electron-builder inserts the native components page for custom uninstall sections.
!define removeDefaultUninstallWelcomePage
!define UNINSTALL_SECTION_NAME "$(mkApp)"
!define MUI_PAGE_HEADER_TEXT "$(mkTitle)"
!define MUI_PAGE_HEADER_SUBTEXT "$(mkSubtitle)"
!define MUI_COMPONENTSPAGE_TEXT_TOP "$(mkHint)"
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE un.mkConfirmRemoval
!define MK_APPROVED "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

Var mkFailed
Var mkProfile
Var mkKeep
Var mkConfirmed
Var mkRemoveData
Var mkRemoveBackups

!macro customUnInit
  !insertmacro mkRejectWipe
  ${GetParameters} $R0
  ${GetOptions} $R0 "/KEEP_APP_DATA" $R1
  ${IfNot} ${Errors}
    StrCpy $mkKeep 1
  ${EndIf}
  ClearErrors
!macroend

; Use the same registry value as app.setLoginItemSettings. Leave other installs alone.
!macro mkRemoveStartup RUN APPROVED
  ClearErrors
  ReadRegStr $0 HKCU "${RUN}" "${APP_ID}"
  !insertmacro mkIfOwnedStartup "$INSTDIR"
    DeleteRegValue HKCU "${RUN}" "${APP_ID}"
    ${If} ${Errors}
      StrCpy $mkFailed 1
    ${Else}
      DeleteRegValue HKCU "${APPROVED}" "${APP_ID}"
    ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

; Never recursively remove the profile root. Walk one entry at a time, refusing
; junctions, links and paths too long for ordinary Win32 file operations.
Function un.mkRemove
  Exch $0
  Push $1
  Push $2
  Push $3
  StrLen $1 $0
  IntCmp $1 259 failed 0 failed
  System::Call 'kernel32::GetFileAttributesW(w r0) i.r1 ?e'
  Pop $2
  ${If} $1 == -1
    StrCmp $2 2 done
    StrCmp $2 3 done failed
  ${EndIf}
  IntOp $2 $1 & 0x400
  StrCmp $2 0 0 failed
  IntOp $2 $1 & 0x10
  ${If} $2 == 0
    ClearErrors
    Delete "$0"
    IfErrors failed done
  ${EndIf}

  FindFirst $1 $2 "$0\*"
  loop:
    StrCmp $2 "" close
    StrCmp $2 "." next
    StrCmp $2 ".." next
    StrCpy $3 $2 1 -1
    ${If} $3 == "."
    ${OrIf} $3 == " "
      StrCpy $mkFailed 1
      Goto next
    ${EndIf}
    ${If} $0 == $mkProfile
    ${AndIf} $2 == "portrait-backups"
    ${AndIf} $mkRemoveBackups != 1
      Goto next
    ${EndIf}
    Push "$0\$2"
    Call un.mkRemove
  next:
    FindNext $1 $2
    Goto loop
  close:
    FindClose $1
    ClearErrors
    RMDir "$0"
    IfErrors 0 done
    ${If} $0 == $mkProfile
    ${AndIf} $mkRemoveBackups != 1
      IfFileExists "$0\portrait-backups\*.*" done
    ${EndIf}
  failed:
    DetailPrint "$0"
    StrCpy $mkFailed 1
  done:
    Pop $3
    Pop $2
    Pop $1
    Pop $0
    ClearErrors
FunctionEnd

!macro mkCleanup ROAMING LOCAL RUN APPROVED
  ${IfNot} ${isUpdated}
  ${AndIf} $mkKeep != 1
    !insertmacro mkRemoveStartup "${RUN}" "${APPROVED}"
    ${If} "${LOCAL}" != ""
      Push "${LOCAL}\marnikit-updater"
      Call un.mkRemove
    ${EndIf}

    ${If} $mkConfirmed == 1
    ${AndIf} "${ROAMING}" != ""
      StrCpy $mkProfile "${ROAMING}\MarniKit"
      ${If} $mkRemoveData == 1
        Push "$mkProfile"
        Call un.mkRemove
      ${ElseIf} $mkRemoveBackups == 1
        ; Check the parent before descending into a backup-only deletion.
        StrCpy $0 $mkProfile
        System::Call 'kernel32::GetFileAttributesW(w r0) i.r0'
        IntOp $0 $0 & 0x400
        ${If} $0 == 0
          Push "$mkProfile\portrait-backups"
          Call un.mkRemove
        ${ElseIf} ${FileExists} "$mkProfile\*.*"
          StrCpy $mkFailed 1
        ${EndIf}
      ${EndIf}
    ${EndIf}
    ${If} $mkFailed == 1
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(mkIncomplete)" /SD IDOK
      SetErrorLevel 2
    ${EndIf}
  ${EndIf}
!macroend

!macro mkSections ROAMING LOCAL RUN APPROVED
  Section /o "un.$(mkData)" MK_DATA
    StrCpy $mkRemoveData 1
  SectionEnd
  Section /o "un.$(mkBackups)" MK_BACKUPS
    StrCpy $mkRemoveBackups 1
  SectionEnd
  Section "un."
    SectionIn RO
    SetShellVarContext current
    !insertmacro mkCleanup "${ROAMING}" "${LOCAL}" "${RUN}" "${APPROVED}"
  SectionEnd

  Function un.mkConfirmRemoval
    StrCpy $mkConfirmed 0
    SectionGetFlags ${MK_BACKUPS} $0
    IntOp $0 $0 & ${SF_SELECTED}
    ${If} $0 != 0
      MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONEXCLAMATION "$(mkConfirm)" /SD IDNO IDYES confirmed
      Abort
    ${EndIf}
    confirmed:
    StrCpy $mkConfirmed 1
  FunctionEnd
!macroend

!macro customUnInstallSection
  !insertmacro mkSections "$APPDATA" "$LOCALAPPDATA" "${MK_RUN}" "${MK_APPROVED}"
!macroend
