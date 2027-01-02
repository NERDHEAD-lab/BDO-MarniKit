; Compile the production removal sections against a disposable fixture, not Windows paths.
Unicode true
RequestExecutionLevel user
Name "MarniKit fixture"
OutFile "${FIXTURE}\prepare.exe"
SilentInstall silent
!define BUILD_UNINSTALLER
!define APP_ID "app.marnikit.fixture"
!define APP_EXECUTABLE_FILENAME "MarniKit-fixture.exe"
!include "FileFunc.nsh"
!include "MUI2.nsh"
!include "nsProcess.nsh"
!include /CHARSET=UTF8 "${PROJECT_DIR}\build\installer.nsh"

!define MUI_COMPONENTSPAGE_NODESC
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Korean"
LangString appCannotBeClosed 1033 "Close the test process."
LangString appCannotBeClosed 1042 "테스트 프로세스를 종료하세요."
Var installMode
Section
  WriteUninstaller "${FIXTURE}\remove.exe"
SectionEnd

Section "un.${UNINSTALL_SECTION_NAME}"
  SectionIn RO
  !insertmacro customCheckAppRunning
  StrCpy $INSTDIR "${FIXTURE}\application"
  ${StdUtils.TestParameter} $0 "nested"
  ${If} $0 == "true"
    StrCpy $INSTDIR "${FIXTURE}\local"
  ${EndIf}
  ${StdUtils.TestParameter} $0 "overlap"
  ${If} $0 == "true"
    StrCpy $INSTDIR "$APPDATA\MarniKit\portrait-backups"
  ${EndIf}
  ${StdUtils.TestParameter} $0 "redirect"
  ${If} $0 == "true"
    StrCpy $INSTDIR "${FIXTURE}\local\marnikit-updater\redirect\new"
  ${EndIf}
  !insertmacro customUnInstall
  ; The driver selects the optional sections without displaying the wizard.
  ${StdUtils.TestParameter} $0 "chosen"
  ${If} $0 == "true"
    StrCpy $mkConfirmed 1
  ${EndIf}
SectionEnd
!insertmacro mkSections "${FIXTURE}\roaming" "${FIXTURE}\local" "Software\${TEST_KEY}\Run" "Software\${TEST_KEY}\Approved"

Function un.onInit
  StrCpy $installMode CurrentUser
  !insertmacro customUnInit
  ${StdUtils.TestParameter} $0 "ko"
  ${If} $0 == "true"
    StrCpy $LANGUAGE 1042
  ${Else}
    StrCpy $LANGUAGE 1033
  ${EndIf}
  ${StdUtils.TestParameter} $0 "data"
  ${If} $0 == "true"
    !insertmacro SelectSection ${MK_DATA}
  ${EndIf}
  ${StdUtils.TestParameter} $0 "backups"
  ${If} $0 == "true"
    !insertmacro SelectSection ${MK_BACKUPS}
  ${EndIf}
FunctionEnd
