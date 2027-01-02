; electron-builder supplies the install/uninstall sections and their registry handling.
!include "LogicLib.nsh"
!include "Sections.nsh"
!define MK_BUILD "${__FILEDIR__}"
!include /CHARSET=UTF8 "${PROJECT_DIR}\packages\i18n\installer.nsh"

; Match the aspect ratio of the shared wizard artwork in both languages.
SetFont /LANG=1042 "Malgun Gothic" 9
SetFont /LANG=1033 "Segoe UI" 9
!define MUI_FINISHPAGE_TEXT "$(mkFinished)"
!ifdef BUILD_UNINSTALLER
  SpaceTexts none
!else
  !define MUI_DIRECTORYPAGE_TEXT_TOP "$(mkDirectory)"
!endif

; Only change labels on electron-builder's account selection page. Keep the
; account name, the selected scope and the builder's elevation handlers.
!macro customInstallMode
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW "${UNINSTALLER_FUNCPREFIX}mkScopeLabels"
!macroend

!macro customHeader
  !ifdef BUILD_UNINSTALLER
    Function un.mkScopeLabels
  !else
    Function mkScopeLabels
  !endif
    Push $R0
    Push $R1
    ${NSD_GetText} $MultiUser.InstallModePage.CurrentUser $R1
    StrLen $R0 "$(onlyForMe)"
    StrCpy $R1 $R1 "" $R0
    ${NSD_SetText} $MultiUser.InstallModePage.CurrentUser "$(mkCurrent)$R1"
    ${NSD_SetText} $MultiUser.InstallModePage.AllUsers "$(mkEveryone)"
    ${NSD_SetText} $MultiUser.InstallModePage.Text "$(mkScope)"
    Pop $R1
    Pop $R0
  FunctionEnd
!macroend

; Reject the stock recursive AppData wipe using both parsers used by the builder.
!macro mkRejectWipe
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--delete-app-data" $R1
  ${IfNot} ${Errors}
  ${OrIf} ${isDeleteAppData}
    SetErrorLevel 2
    Quit
  ${EndIf}
  ClearErrors
!macroend

; Never kill a running editor or another program that shares its path prefix.
!macro customCheckAppRunning
  System::Call 'kernel32::GetTickCount() i.r2'
  ${Do}
    ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
    ${If} $R0 == 603 ; process not found
      ${ExitDo}
    ${EndIf}
    System::Call 'kernel32::GetTickCount() i.r3'
    IntOp $3 $3 - $2
    ${If} ${isUpdated}
    ${AndIf} $3 < 15000
      Sleep 500
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +3
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${Loop}
  ${nsProcess::Unload}
!macroend

!define MK_RUN "Software\Microsoft\Windows\CurrentVersion\Run"
!macro mkIfOwnedStartup LOCATION
  ${If} $0 == '"${LOCATION}\${APP_EXECUTABLE_FILENAME}" --startup'
  ${OrIf} $0 == '${LOCATION}\${APP_EXECUTABLE_FILENAME} --startup'
  ${OrIf} $0 == '"${LOCATION}\${APP_EXECUTABLE_FILENAME}" "--startup"'
!macroend

!macro mkUnsafePath
  MessageBox MB_OK|MB_ICONSTOP "$(mkBadPath)" /SD IDOK
  SetErrorLevel 2
  Quit
!macroend

; The builder recursively moves the previous installation during an upgrade.
; Inspect subdirectories before that move, including directory junctions.
!ifdef BUILD_UNINSTALLER
  !define MK_CHECK_TREE un.mkCheckTree
!else
  !define MK_CHECK_TREE mkCheckTree
!endif
Function ${MK_CHECK_TREE}
  Exch $0
  Push $1
  Push $2
  Push $3
  FindFirst $1 $2 "$0\*"
  loop:
    StrCmp $2 "" done
    StrCmp $2 "." next
    StrCmp $2 ".." next
    StrCpy $3 "$0\$2"
    System::Call 'kernel32::GetFileAttributesW(w r3) i.r3'
    IntOp $3 $3 & 0x410
    ${If} $3 >= 0x400
      !insertmacro mkUnsafePath
    ${ElseIf} $3 = 0x10
      Push "$0\$2"
      Call ${MK_CHECK_TREE}
    ${EndIf}
  next:
    FindNext $1 $2
    Goto loop
  done:
  FindClose $1
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; The stock remover owns the whole install directory. Never let it overlap storage.
!macro mkCheckLocation DIR
  SetShellVarContext current
  Push $0
  Push $1
  Push $2
  Push $3
  ; NSIS GetFullPathName returns empty for new directories.
  StrCpy $1 "${DIR}"
  System::Call 'kernel32::GetFullPathNameW(w r1, i ${NSIS_MAX_STRLEN}, w .r0, p 0) i.r2'
  ${If} $2 >= 260
  ${OrIf} $2 == 0
    StrCpy $0 ""
  ${ElseIf} ${FileExists} "$0\*.*"
    GetFullPathName $0 "$0"
  ${EndIf}
  !insertmacro mkDisjoint "$APPDATA\MarniKit"
  !insertmacro mkDisjoint "$LOCALAPPDATA\marnikit-updater"
  ; Reject existing junctions in a chosen path, including parents of a new folder.
  StrCpy $3 $0
  ${DoWhile} $3 != ""
    System::Call 'kernel32::GetFileAttributesW(w r3) i.r2'
    ${If} $2 != -1
      IntOp $2 $2 & 0x400
      ${If} $2 != 0
        !insertmacro mkUnsafePath
      ${EndIf}
    ${EndIf}
    ${GetParent} "$3" $3
  ${Loop}
  ${If} ${FileExists} "$0\*.*"
    Push "$0"
    Call ${MK_CHECK_TREE}
  ${EndIf}
  Pop $3
  Pop $2
  Pop $1
  Pop $0
  ${If} $installMode == "all"
    SetShellVarContext all
  ${EndIf}
  ClearErrors
!macroend

!macro mkDisjoint ROOT
  StrCpy $1 "${ROOT}"
  System::Call 'shlwapi::PathIsPrefixW(w r0, w r1) i.r2'
  ${If} $2 == 0
    System::Call 'shlwapi::PathIsPrefixW(w r1, w r0) i.r2'
  ${EndIf}
  ${If} $2 != 0
  ${OrIf} $0 == ""
  ${OrIf} $1 == ""
    !insertmacro mkUnsafePath
  ${EndIf}
!macroend

!ifdef BUILD_UNINSTALLER
  !macro customUnInstall
    !insertmacro mkCheckLocation "$INSTDIR"
  !macroend
  !include /CHARSET=UTF8 "${MK_BUILD}\cleanup.nsh"
!else
  Var mkPreviousStartup
  !macro mkRememberStartup
    Push $0
    ReadRegStr $0 HKCU "${MK_RUN}" "${APP_ID}"
    !insertmacro mkIfOwnedStartup "$installationDir"
      ${If} $installationDir != $INSTDIR
        StrCpy $mkPreviousStartup $0
      ${EndIf}
    ${EndIf}
    Pop $0
    ClearErrors
  !macroend

  !macro customInit
    !insertmacro mkRejectWipe
    ; Only the next include (installUtil.nsh) uses our retry policy.
    !define MK_TEMPLATES "${__FILEDIR__}"
    !cd "${MK_BUILD}\nsis"
  !macroend

  !macro customInstall
    !ifndef MK_RETRY_INCLUDED
      !error "Review electron-builder's installUtil.nsh include order"
    !endif
    ; Only migrate the same command if setup succeeded and nobody changed it.
    ${If} $mkPreviousStartup != ""
      ReadRegStr $0 HKCU "${MK_RUN}" "${APP_ID}"
      ${If} $0 == $mkPreviousStartup
        WriteRegStr HKCU "${MK_RUN}" "${APP_ID}" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --startup'
      ${EndIf}
    ${EndIf}
  !macroend
!endif
