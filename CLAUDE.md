# 청원가구마을 통합대장 — 프로젝트 규칙서

@AGENTS.md

## 프로젝트 개요

- 청원가구마을 109호·110호 매장(삼익가구, 홍대홈루가레스, 아진인테리어가구)의 장부 웹앱이다.
- 계약·주문, 입금·잔금, 배송 일정, 매장 재고, 매입·매출, 거래처, 고객을 한 곳에서 관리한다.
- 원래는 Claude 사이트 안의 앱(https://claude.ai/artifact/8s4Hu8spyK8i8QV1TbGtvj)이었고, 2026-12-19에 챗봇(바탕화면 my-app)과 별도인 이 프로젝트로 옮겼다. 원본 HTML은 `original/index.html`에 보관한다.
- 사용자(프로젝트 주인)는 개발자가 아닌 매장 운영자다. 설명은 쉬운 말로 짧게 하고, 결정이 필요하면 선택지를 붙여 묻는다.

## 기술 스택

- Next.js 16 (App Router) + React 19 + TypeScript
- 저장소: Supabase (프로젝트 `tonghap-ledger`, 서울 지역)
  - 표 `docs`: 장부 전체. 묶음 이름(`col`) + 문서 번호(`id`) + 내용(`data`)
    - 묶음: `contracts`(계약), `customers`(고객), `vendors`(거래처), `ledger`(매입매출), `meta`(설정, id=`settings`)
  - 표 `members`: 장부를 볼 수 있는 계정. 사장님 계정 하나만 들어 있다. 새로 가입해도 자동으로 들어가지 않으며(2026-12-19 자동 등록 없앰), 새 가입도 Supabase 설정에서 막아 두었다(사장님 계정 하나를 직원과 같이 씀).
  - 보관함 `attachments`: 첨부 사진·서류 (비공개)
  - 구조는 `db/schema.sql`에 있다.
- 로그인: Supabase Auth (이메일 + 비밀번호)
- 배포: Vercel

## 폴더 구조

- `app/page.tsx` — 첫 화면. 로그인했으면 장부, 아니면 로그인 화면
- `app/login-form.tsx` — 로그인 화면 (계정 만들기는 닫음)
- `app/ledger-view.tsx` — 장부 화면을 띄우는 곳
- `app/api/blob/[...path]/route.ts` — 첨부 파일 열기 (`/_blob/파일이름` 주소가 여기로 연결됨)
- `app/globals.css` — 장부 디자인 (원래 앱에서 그대로 옮김)
- `public/ledger/app.js` — 장부 화면의 실제 동작 코드 (원래 앱에서 거의 그대로 옮김)
- `lib/ledger-bridge.ts` — 장부 코드가 쓰던 Claude 저장 기능을 Supabase로 바꿔 주는 연결 코드
- `lib/ledger-markup.ts` — 장부 화면의 뼈대 HTML
- `lib/supabase-browser.ts` — Supabase 연결
- `lib/contacts-import.ts` — 휴대폰 연락처 파일(.vcf)을 고객·계약으로 옮기는 규칙
- `lib/autofill.ts` — 고객 이름·전화 자동 찾기, 제품의 지난번 가격·원가 채우기
- `lib/quick.ts` — 홈 빠른 입력(입금 받기·배송 완료)의 계약 고르기 목록
- `lib/home-summary.ts` — 홈 맨 위 오늘 할 일·받을 돈·줄 돈 계산
- `lib/account.ts` — 새 비밀번호 확인, 다른 기기에서 로그아웃당했는지 판단
- `lib/*.test.ts` — 위 규칙들의 자동 테스트 (Vitest)
- `db/schema.sql` — Supabase 표·보안 규칙
- `original/` — 원래 Claude 앱 HTML 보관본 (배포하지 않음)

## 자주 쓰는 명령

- `npm run dev` — 개발 서버 실행 (http://localhost:3000)
- `npm run lint` — 코드 검사
- `npm run build` — 배포용 빌드 (오류 확인)
- `npm test` — 자동 테스트 (핵심 계산이 맞는지 확인)

## 작업 절차 (검증 루프)

아래를 매번 반복(루프)한다.

1) 변경한다
→ 2) `npm run lint`와 `npm run build`를 실행해 오류가 없는지 확인한다
→ 3) 화면이 바뀐 작업이면 `npm run dev`로 띄워 실제로 보이는지 확인한다
→ 4) 문제가 있으면 고치고 다시 1)로
→ 5) 통과하면 git 커밋으로 그 상태를 남긴다.
     커밋 메시지는 한국어로 무엇을 왜 바꿨는지 한 줄.
     검증을 통과하지 못한 상태는 커밋하지 않는다.
→ 6) 무엇을 왜 바꿨는지 한 줄로 요약해 알려준다.

## 작업 규칙

### 언어

- 모든 설명과 주석은 한국어로 작성한다.

### 파일 위치

- 새 파일은 통합대장 폴더 안에만 만든다.

### 기술 스택

- 기술 스택은 Next.js로 고정한다. 다른 프레임워크로 바꾸거나 마이그레이션을 제안하지 않는다. 배포는 Vercel을 사용한다.
- 저장소는 Supabase로 고정한다.
- 이 프로젝트의 Next.js는 버전 16이다. 코드를 쓰기 전에 `AGENTS.md`의 안내대로 `node_modules/next/dist/docs/`의 문서를 확인한다.

### 변경 알림

- 코드를 바꾸면 반드시 무엇을 왜 바꿨는지 한 줄로 알려준다.

### 장부 데이터 보호

- 장부에는 실제 고객 이름, 전화번호, 주소, 금액이 들어 있다. 데이터를 지우거나 한꺼번에 바꾸는 작업은 먼저 사용자에게 묻는다.
- 저장 묶음 이름과 항목 이름(예: `payments`, `items`, `deliveryDate`)을 바꾸지 않는다. 바꾸면 이미 저장된 장부가 안 보일 수 있다.
- Supabase 보안 규칙(RLS: `members`에 있는 계정만 장부를 보고 고침)을 풀거나 보관함을 공개로 바꾸지 않는다.
- 큰 수정 전에는 사용자에게 설정·백업 화면에서 백업을 받아 두라고 안내한다.
- 배포된 앱에서 확인할 때 넣는 예시 기록은 id를 `zz`로 시작하게 하고, 확인이 끝나면 바로 지운 뒤 장부 건수가 원래대로인지 확인한다. 실제 비밀번호 바꾸기·모든 기기 로그아웃은 직접 누르지 않고 사용자에게 맡긴다.

### 비밀 정보와 커밋 제외

- `.env` 등 비밀 정보 파일과 `node_modules` 폴더는 `.gitignore`에 등록해 두고, 절대 커밋하지 않는다. (`.gitignore`에 `.env*`와 `node_modules`가 등록되어 있다. Vercel에 올리지 않도록 `.vercelignore`에도 등록했다.)
- `.env.local`에는 공개해도 되는 Supabase 주소와 공개 키만 둔다. 관리자 키(service_role)는 앱 코드에 넣지 않는다.

### 외부 서비스 인증

- 외부 서비스 인증이 필요하면 토큰 값을 사용자에게 묻거나 채팅에 출력하지 말고, `.env`에 있는 값을 읽어서 사용한다.
- 예: Supabase 작업은 Supabase CLI(`npx supabase`)로 `.env`의 `SUPABASE_ACCESS_TOKEN`을 써서 한다. 프로젝트 번호: `rpzerfvvjbelieezmsih`
- 예: Vercel 작업(배포 등)은 Vercel CLI(`npx vercel`)로 `.env`의 `VERCEL_TOKEN`을 써서 인증해 한다.
- 토큰은 명령 문자열·변수에 담아 실행하지 말고 `--token "$VERCEL_TOKEN"`처럼 바로 넘기며, 출력은 `grep -v -F "$VERCEL_TOKEN"`으로 걸러 토큰이 화면에 찍히지 않게 한다 (2026-12-19 토큰이 출력에 찍힌 실수가 있었음).
- 필요한 값이 `.env`에 없으면 값을 묻지 말고, 어떤 이름의 변수를 `.env`에 넣어 달라고만 안내한다.

### 서브에이전트

- 서브에이전트는 작업이 크거나 검토처럼 다른 눈이 필요할 때만 쓴다.

### 커밋

- 커밋 메시지는 한국어로, 무엇을 왜 바꿨는지 한 줄로 적는다.
- 커밋하기 전에 `.env` 같은 비밀 값 파일이 커밋에 들어가지 않았는지 확인한다. (`git status`와 `git diff --cached --name-only`로 확인)
