# 사도 스무고개

방장 한 명이 비밀 사도를 고르고, 참가자 최대 50명이 공동 기록을 보며 20회 안에 맞히는 한국어 웹 게임입니다. 사도 데이터는 [공용 저장소](https://github.com/boldle-mybol/trickcal-kr-apostles)의 Git 서브모듈로 관리합니다.

## 플레이

1. 방장이 닉네임과 사도를 선택하고 방을 만든 뒤 초대 링크 또는 8자리 코드를 공유합니다.
2. 한 명 이상 입장하면 방장이 시작합니다. 게임 중에도 입장할 수 있습니다.
3. 참가자는 성격·종족·역할·배치열·공격 방식 중 하나의 값을 묻거나 사도 한 명을 지목합니다. 서버가 속성 코드의 정확한 일치 여부 또는 사도 ID로 판정합니다. 별칭은 검색 전용입니다.
4. 질문과 추측 모두 공동 기회를 1회 사용합니다. 중복·동시 제출로 거절된 요청은 차감하지 않습니다. 20번째에 맞혀도 성공합니다.
5. 같은 탭에서 새로고침하면 세션을 복구합니다. 나가도 누적 명단에 남습니다. 방장이 시작 전에 세션을 잃으면 새 방을 만드세요.

## GitHub에 올리기

로컬 저장소에서 조직에 만든 빈 저장소로 올립니다. GitHub 웹 파일 업로드는 서브모듈 참조를 보존하지 않습니다.

```sh
cd ~/Desktop/apostle-20
git remote add origin https://github.com/boldle-mybol/apostle-20.git
git push -u origin main
```

## Vercel + Redis

- Vercel에서 게임 저장소 루트를 가져옵니다. Framework Preset은 Other, Node.js는 24.x를 권장합니다. vercel.json에서 빌드와 정적 출력 경로를 지정합니다.
- 쓰기 및 EVAL이 가능한 Upstash Redis를 연결합니다. 서버 환경 변수에 UPSTASH_REDIS_REST_URL과 UPSTASH_REDIS_REST_TOKEN을 지정합니다. KV_REST_API_URL과 KV_REST_API_TOKEN 쌍도 지원합니다. Redis TCP 주소는 사용할 수 없습니다. 토큰은 public이나 Git에 넣지 마세요.
- 서브모듈 접근 권한을 확인하고 배포합니다. 빌드 로그에서 사도 검증 성공을 확인하세요. 데이터가 빠지면 빌드가 실패합니다. 필요하면 서브모듈을 초기화한 로컬 체크아웃에서 Vercel CLI로 배포합니다.
- 일반 창에서 방을 만들고 시크릿 창에서 참여해 시작, 질문, 정답 공개를 확인하세요.
- 정적 화면과 단일 함수 /api/game만 사용합니다. 방당 Redis 키 하나가 마지막 변경 후 2시간 뒤 만료됩니다. 조회는 GET 1회, 변경은 GET과 원자적 비교·저장으로 처리합니다. 대기 중 5초, 진행 중 3초마다 확인하고 변경이 없으면 204를 반환합니다. 숨긴 탭과 종료된 게임은 조회를 멈춥니다. 참가자 수에 비례해 호출이 늘어납니다.
- 소규모 초대용입니다. 계정 인증과 IP별 요청 제한은 없습니다. 불특정 다수에게 공개하기 전 Vercel에서 호출량과 비용 한도를 확인하세요.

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
