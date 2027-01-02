# 화면과 아이콘

[개발 방향](../development.md) | [현재 앱 첫 화면](app.png)

합성 가문으로 촬영한 [일반 설정](settings.png), [게임](settings-game.png), [고급 설정](settings-advanced.png), [정보](settings-about.png), [영어 최소 창](settings-en.png)을 비교할 수 있다. [업데이트 화면](settings-updates.png)은 개발판에서 예시 응답으로 확인한 화면이다. 설치판은 새 버전이 있을 때 앱에서 다운로드할 수 있다.

## 현재 앱

[창 제목 표시줄](../../src/renderer/src/window-header.tsx)의 왼쪽 버튼으로 [사이드바를 접거나 펼친다](sidebar-collapsed.png). 앱은 마지막 상태로 다시 열린다. 제목 표시줄의 빈 곳을 끌어 창을 옮긴다. 닫기 버튼은 일반 설정의 트레이 옵션을 따른다.

앱 아이콘과 이름은 [사이드바](../../src/renderer/src/sidebar.tsx) 맨 위에 둔다. 접으면 아이콘만 남는다. 내 가문 버튼을 누르면 가문이 하나일 때 바로 열리고, 여러 개일 때는 [가문 목록](sidebar-families.png)이 열린다.

화면 제목과 작업 버튼은 사이드바 오른쪽에 별도 줄로 배치한다. [영어 최소 창](caption-applied-en.png)에서 일괄 적용 후 125%로 확대해도 이미지 추가 버튼과 창 제어 버튼이 분리되어 있다.

[초상화 편집기](app.png)에서 직업, 전직, 보스와 커스텀 태그를 지정한다. 편집기 상단의 [프리셋 관리](presets.png)에서 태그별 이미지를 연결한다. 화면 상단의 초상화 편집기 또는 좁은 창의 뒤로 가기 화살표를 누르면 기존 검색어, 태그 필터와 선택이 유지된다. 아래 화면은 합성 데이터로 촬영했다.

- [초상화 설정](portrait-settings-ko.png)에서 항목별 위치와 글꼴, 글자 색, 라벨 색과 높이, 불투명도를 바꾼다. [왼쪽 손잡이](portrait-labels-snap.png)로 순서를 바꾸거나 오른쪽 미리보기에서 텍스트를 직접 끈다. [사용자 지정 위치](portrait-labels-custom.png)와 상단, 중간, 하단 선택이 드래그에 따라 바뀐다. [하단 제한](portrait-labels-boundary.png), [검은사막 서식 변경 전후](portrait-labels-comparison.png), [사용자 지정 서식](portrait-labels-style.png), [긴 이름 자동 맞춤](portrait-labels-fit.png), [영어 최소 창](portrait-labels-en.png)을 비교할 수 있다.
- [보스 조건과 표시 문구](custom-label-boss.png)에서 `{tagName} 주차용`으로 설정하면 카란다 주차용이 표시된다. 기존 라벨도 연필을 눌러 수정할 수 있다.
- [카테고리 관리](tag-groups-ko.png)에서 주간퀘에 태그 두 개를 넣었다. [캐릭터 목록](grouped-tags-ko.png)과 [카테고리 라벨](custom-labels-ko.png)에서 표시 결과를 확인한다. [한국어 최소 창](custom-labels-min-ko.png)과 [영어 최소 창](custom-labels-min-en.png)에서 왼쪽 설정을 스크롤해도 미리보기는 고정된다.
- [게임 적용 확인](game-confirm.png)에서 바꿀 대상을 확인한다. [백업 관리](backup-manager.png)에서 원본을 선택해 복원한다. [변경 알림](portrait-change.png)은 화면 하단 중앙에 표시한다.
- [리소스팩 추가](compose.png)에서 여러 초상화의 구도를 맞추고 태그와 팩 정보를 저장한다. 작성자 링크는 사이트 아이콘과 함께 짧게 표시한다.
- [리소스 관리](resources.png)에서 팩 이름을 누르면 작성자 아래에 링크와 코멘트가 차례로 보인다. [코멘트가 없는 팩](pack-no-comment.png)은 링크 아래에 지원 태그를 바로 표시한다. [접은 상태](packs-closed.png)에서는 이름 옆에 버전만 표시한다. 버전이 없는 팩은 이름만 표시한다.
- [일괄 적용](batch-app.png)에서 태그 유형의 순서와 제외를 정한다. [돋보기에 마우스를 올리면](tag-peek.png) 해당 유형의 기본 태그와 직접 추가한 태그가 보인다. 클릭하면 리소스 관리가 열린다. [이미지 출처](overrides.png)에서 카란다는 바닐라 보스, 선물상자는 귀여운 버전으로 선택된 것을 확인할 수 있다.

## 컨텐츠 알림

[주간 시간표](boss-calendar-ko.png)는 2026년 12월 31일 한국 시간 19시 47분 18초로 고정했다. 오늘 위치는 빨간 선, 다음 출현은 금색 테두리로 표시한다. [선물상자 일요일 일정](boss-calendar-event.png)은 12월 20일 17시 25분 출현 전이다. [한국어 최소 창](boss-calendar-ko-min.png), [영어 최소 창](boss-calendar-en.png), [영어 125%](boss-calendar-zoom.png)도 확인할 수 있다.

[일정 추가](calendar-add-ko-min.png)에서 매주 목요일과 토요일에 길드 레이드를 설정했다. [주간 캘린더](calendar-events-ko.png)에는 보스와 동시에 진행하는 푸전도 보인다. [사용자 지정 알림](calendar-list-ko.png)에서 개인 일정만 모아 관리한다.

[벨 개별 설정](boss-vell-ko.png)에서 알림 시점을 30분 전으로 지정하고 금요일 밤부터 다음 날 아침까지 제외했다. 공통 설정에서 [요일](boss-days-ko.png), [시간대](boss-alerts-ko-min.png), [사용자 지정](boss-alerts-ko.png)을 각각 조정할 수 있다.

[보스 알림 설정](boss-alerts-ko.png)에서는 보스 5종과 알림 시점 4개를 고르고 주말, 야간, 점심시간을 제외했다. 최소 창에서 [한국어](boss-alerts-ko-min.png), [영어](boss-alerts-en.png), 125% 확대 시 [한국어](boss-alerts-ko-zoom.png)와 [영어](boss-alerts-zoom.png)를 비교할 수 있다. 모든 설정은 합성 프로필의 예시다.

## HTML 시안의 초상화 편집기

왼쪽은 도구 전환과 태그 필터, 가운데는 캐릭터 선택, 오른쪽은 한 장 편집에 쓴다. 선택과 적용에만 금색을 강조한다. 컨텐츠 알림은 별도 메뉴로 남겨 둔다.

![초상화 편집기 전체 시안](overview.png)

## HTML 시안에서 태그에 맞춰 한 번에 바꾸기

**프리셋 일괄 적용**에서 예제 JSON을 받은 뒤 다시 불러온다. 예제인 ‘월드보스 도감’은 가모스와 카란다 등 일치하는 태그마다 다른 주차 문구를 붙인다. 여러 태그가 맞으면 캐릭터의 태그 순서에서 처음 일치한 규칙을 쓴다. 매칭되지 않은 캐릭터와 변경 수를 확인하고 적용한다.

![태그에 따라 다른 프리셋을 적용하는 창](batch.png)

시안은 `name`, `theme`, `color`, `font`, `rules`를 읽는다. 각 규칙에는 `tag`와 선택 항목인 `label`이 있다. 현재 앱은 [ZIP 형식](../resources.md)과 태그 유형 우선순위를 사용한다.

## 구도 정하기

오른쪽 **이미지 교체** 또는 **자르기**에서 원본을 프레임 안으로 옮긴다. 세로 구도를 보면서 확대하고 위치를 초기화할 수 있다. 자르기를 완료한 다음 편집을 적용한다.

![세로 프레임과 확대 조절](crop.png)

## 게임 UI 겹침 확인

상단 아이콘과 하단 숫자를 켜고 이름, 직업, 태그 문구가 가려지는지 본다. 여러 장을 작게 보면서 글자 크기와 대비도 비교한다. 캐릭터 정보와 수치는 시안용 예시다.

![기운과 강화 스택이 보이는 캐릭터 선택창 시안](ingame.png)

## 확정 아이콘

![노란 안전모를 쓴 흑정령](helmet.png)

비공식 런처의 노란 안전모 앞에 기존 가면의 흑정령 나선 문양을 흰색으로 그리고, 초록색으로 한 픽셀 두께의 외곽선을 둘렀다. 챙을 오른쪽으로 살짝 기울이고, 그 아래에 흑정령의 붉은 눈과 웃는 입을 그렸다. [32×32 원본](../../assets/icons/MarniKit.xpm)을 [투명 PNG](../../assets/icons/MarniKit.png)로 내보내 사이드바에는 1배, 빈 이미지 목록에는 3배로 표시한다. [Windows 아이콘](../../assets/icons/MarniKit.ico)에서 16, 48픽셀은 [소형 원본](../../assets/icons/MarniKit-16.xpm)을, 32, 64, 96, 128, 192, 256픽셀은 32×32 원본을 정수 배율로 그린다.

[이전 가면 시안의 해상도 비교](icon-grid.png)

## 자료 범위

초기 시안은 화면 설명용으로만 남겨 두었다. 게임 이미지와 상표에 대한 권리는 펄어비스에 있다. 시안과 문서용 캡처는 설치 파일에 포함하지 않는다.
