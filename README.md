# 사도 스무고개

사도 스무고개는 [boldle-mybol/trickcal-kr-apostles](https://github.com/boldle-mybol/trickcal-kr-apostles)의 사도 데이터를 게임에 활용하는 방법을 보여 주는 데모 게임입니다.

방장 한 명이 비밀 사도를 고르고, 참가자 최대 50명이 공동 기록을 보며 20회 안에 맞히는 한국어 웹 게임입니다. 사도 데이터는 [공용 저장소](https://github.com/boldle-mybol/trickcal-kr-apostles)의 Git 서브모듈로 관리합니다.

## 플레이

1. 방장이 검색창에서 이름 또는 별칭으로 사도를 찾아 선택하고 방을 만든 뒤 초대 링크 또는 8자리 코드를 공유합니다.
2. 방장과 참가자의 닉네임은 입장 시 ‘졸린 교주’처럼 100가지 교주 닉네임 중에서 무작위로 방 안에서 중복 없이 자동 배정합니다. 방 생성과 동시에 게임이 시작되며 첫 참가자부터 바로 질문할 수 있습니다. 게임 중에도 입장할 수 있습니다.
3. 종족·성격·역할·공격 방식·배치열은 각각 2회까지 방 전체에서 질문할 수 있습니다. 맞힌 뒤에도 횟수가 남으면 다른 값을 물을 수 있습니다. 방장은 속성 질문과 실제 답을 즉시 확인하고 5초 안에 ‘부정’으로 답을 뒤집을 수 있습니다. 부정은 질문당 한 번, 게임당 세 번까지 가능합니다. 참가자에게는 5초 뒤 질문과 최종 답만 공개됩니다. 게임 종료 후 부정한 질문과 실제 답을 빨간색으로 표시합니다.
4. 나머지 질문은 120자 이내로 직접 작성합니다. 방장이 ‘예 / 아니요 / 애매해요 / 모르겠어요 / 답변 불가’ 중 하나를 고르면 다음 차례가 열립니다. 방장이 나갔다면 복귀해야 답변할 수 있습니다. 속성 키워드가 있으면 제출 전에 경고가 표시됩니다. 취소하면 기회가 차감되지 않습니다. 속성을 직접 묻는 질문에는 방장이 ‘답변 불가’를 선택할 수 있으며 이때도 제출한 질문의 비용은 1회입니다. 나머지 직접 질문에는 사실대로 답합니다.
5. 속성 질문, 직접 질문, 정답 도전은 공동 기회 20회에서 각 1회씩 사용합니다. 마지막 1회는 정답 도전만 가능합니다. 방장 답변과 거절된 제출은 차감하지 않습니다. 정답은 사도 ID로 판정하며 별칭은 검색 전용입니다.
6. 같은 브라우저 프로필과 사이트에서 방 코드 또는 링크로 다시 들어오면 저장된 토큰으로 기존 닉네임과 역할을 복구합니다. 탭을 닫아도 유지됩니다. 공용 기기에서는 다른 사용자도 같은 권한으로 복귀할 수 있으므로 사용 후 사이트 데이터를 지우세요. 나가도 누적 명단에 남습니다.

## 방장용 속성 아이콘

아이콘은 `public/assets/icons/속성폴더/`에서 불러옵니다. WebP가 없으면 같은 이름의 PNG를 사용합니다. 파일이 없으면 속성값의 첫 글자가 표시됩니다. 아이콘은 아래 순서로 한 줄에 글자 크기로 표시됩니다.

| 속성 | 파일명 |
|---|---|
| 종족 (`race`) | 요정 `sprite.webp`, 마녀 `witch.webp`, 엘프 `elf.webp`, 수인 `werebeast.webp`, 정령 `elemental.webp`, 유령 `phantom.webp`, 용족 `dragon.webp`, 미스틱 `mystic.webp` |
| 성격 (`personality`) | 순수 `innocent.webp`, 냉정 `composed.webp`, 광기 `mad.webp`, 활발 `vivacious.webp`, 우울 `depressed.webp`, 공명 `resonance.webp` |
| 역할 (`role`) | 탱커 `tank.webp`, 딜러 `dealer.webp`, 서포터 `supporter.webp` |
| 공격 방식 (`attackType`) | 물리 `physical.webp`, 마법 `magic.webp` |
| 배치열 (`position`) | 전열 `front.webp`, 중열 `middle.webp`, 후열 `back.webp`, 모든열 `all.webp` |

## GitHub에 올리기

로컬 저장소에서 조직에 만든 빈 저장소로 올립니다. GitHub 웹 파일 업로드는 서브모듈 참조를 보존하지 않습니다.

```sh
cd ~/Desktop/apostle-20
git remote add origin https://github.com/boldle-mybol/apostle-20.git
git push -u origin main
```

## Vercel + Redis

- Vercel에서 게임 저장소 루트를 가져옵니다. Framework Preset은 Other, Node.js는 24.x를 권장합니다. vercel.json에서 빌드와 정적 출력 경로를 지정합니다.
- 쓰기 및 EVAL, PUBLISH, SUBSCRIBE이 가능한 Upstash Redis를 연결합니다. 서버 환경 변수에 UPSTASH_REDIS_REST_URL과 UPSTASH_REDIS_REST_TOKEN을 지정합니다. KV_REST_API_URL과 KV_REST_API_TOKEN 쌍도 지원합니다. Redis TCP 주소는 사용할 수 없습니다. 토큰은 public이나 Git에 넣지 마세요.
- 서브모듈 접근 권한을 확인하고 배포합니다. 빌드 로그에서 사도 검증 성공을 확인하세요. 데이터가 빠지면 빌드가 실패합니다. 필요하면 서브모듈을 초기화한 로컬 체크아웃에서 Vercel CLI로 배포합니다.
- 일반 창에서 방을 만들고 시크릿 창에서 참여해 자동 시작, 질문, 정답 공개를 확인하세요.
- 정적 화면과 단일 Vercel 함수 /api/game을 사용합니다. 마지막 변경 후 2시간이 지나면 Redis 방 키가 만료됩니다.
- Fluid Compute를 켜고 함수 제한을 300초로 설정합니다(vercel.json). 참가자는 POST 본문에 세션 토큰을 보내 SSE 스트림을 엽니다. Redis Pub/Sub 채널에는 방 버전만 발행합니다. 서버가 구독 확인 직후와 변경 시 Redis에서 최신 상태를 읽고 참가자별로 필터링합니다. 5초 제출 제한 중에도 계속 수신합니다.
- 연결마다 15초 간격으로 유지 신호를 보내며 270초 후 자동으로 재연결합니다. 연결 장애 시 최대 30초까지 재시도 간격을 늘립니다. 숨긴 탭에서는 연결을 닫고 복귀하면 최신 상태를 받습니다. 게임이 끝나면 종료합니다. 세션별 동일 IP에서 분당 8회까지 연결을 시도할 수 있습니다.
- 배포 확인 시 두 창 모두 실시간 연결 표시가 뜨고 개발자 도구에서 text/event-stream 응답이 유지되는지 확인하세요. 한 창에서 제출한 직후 다른 창에서도 제출해 첫 창의 쿨타임 중 기록이 바뀌는지 확인합니다. 장시간 연결은 Vercel 메모리를 사용하며 열린 화면 수만큼 Redis 구독이 필요합니다.
- 소규모 초대용입니다. 계정 인증은 없습니다. 불특정 다수에게 공개하기 전 Vercel에서 호출량과 비용 한도를 확인하세요.

## 로컬 확인

Node.js 22.12 이상에서 별도 패키지 설치 없이 실행합니다.

```sh
git submodule update --init --recursive
npm run build
npm test
npm start
```

http://127.0.0.1:3000 에서 로컬 미리보기를 엽니다. local.js만 메모리로 Redis를 모사하며 만료 없이 재시작 시 초기화됩니다. 배포 함수는 Redis 연결 실패 시 503을 반환합니다.

## 데이터 동기화

매일 한국 시간 04시 17분 또는 GitHub Actions → Sync characters → Run workflow에서 원본 main을 확인합니다. 변경이 없으면 커밋하지 않습니다. 변경 시 JSON 구문, 스키마, 중복과 기존 ID 유지, 허용 코드, image 금지, 빌드와 테스트를 확인하고 data/characters 참조만 갱신합니다. public/characters.json은 빌드 산출물입니다. 한글 매핑은 public/schema.js에 있습니다.

Actions의 contents 쓰기와 PR 쓰기 권한이 필요합니다. 보호 브랜치 또는 저장소 변수 SYNC_USE_PR=true이면 PR을 생성하므로 저장소에서 Actions의 PR 생성을 허용해야 합니다. 충돌 시 강제 푸시하지 않습니다. 기존 동기화 브랜치가 있으면 해당 PR을 확인하세요. 승인·병합 후 Vercel에서 배포 상태를 확인하고 자동 배포가 시작되지 않으면 최신 main을 직접 배포합니다. 워크플로 자체는 배포를 호출하지 않습니다.

## 요청 제한

- IP당 전체 60초 180회, 생성 10분 5회, 입장 60초 12회로 설정했습니다. Redis에서 첫 요청부터 고정 구간으로 계산하며 초과 시 429와 Retry-After를 반환합니다. 같은 공유기를 쓰면 한도를 공유합니다. 교실 등에서 여러 명이 접속할 경우 limits.js의 값을 조정하세요.
- 참가자 세션별 성공한 제출 후 5초 동안 질문과 추측을 제한합니다. 다른 사람의 제출과 기록 조회는 계속됩니다. 새 세션으로 재입장하면 별도 참가자로 취급합니다.
- API는 JSON POST만 받고 본문은 2048바이트로 제한합니다. vercel.json은 배포 시 CSP와 프레임 삽입 금지 등 응답 헤더를 설정합니다.
- 애플리케이션 제한은 함수 호출과 Redis 접근 후 적용됩니다. 배포 후 Vercel 프로젝트의 Firewall에서 별도로 Request Path equals /api/game, IP 기준 1분 200회, 초과 시 429로 설정하고 활성화하세요. 이 규칙은 저장소만으로 적용되지 않습니다.
