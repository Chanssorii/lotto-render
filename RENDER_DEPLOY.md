# 🎱 로또 계산기 - Render 배포 가이드

## 🚀 배포 방법 (5분)

### 1단계: GitHub에 업로드

```bash
# 프로젝트 폴더에서
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_ID/lotto-calculator.git
git push -u origin main
```

### 2단계: Render 연결

1. [render.com](https://render.com) 접속 → GitHub 로그인
2. **"New +"** → **"Web Service"** 클릭
3. **"Connect a repository"** → GitHub 저장소 선택
4. 설정 확인:
   - **Name:** lotto-calculator (원하는 이름)
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Plan:** Free

5. **"Create Web Service"** 클릭

### 3단계: 배포 완료!

약 2-3분 후:
```
https://lotto-calculator.onrender.com
```

---

## ⚠️ Render Free 특성

| 항목 | 내용 |
|------|------|
| **슬립** | 15분 비활성 시 슬립 (첫 요청 30~60초 대기) |
| **월 사용량** | 750시간/월 (충분) |
| **대역폭** | 100GB/월 |
| **빌드 시간** | 500분/월 |

### 슬립 vs Glitch

| 플랫폼 | 슬립 시간 | 깨어나는 시간 |
|--------|----------|--------------|
| Glitch | 5분 | 10~30초 |
| **Render** | **15분** | **30~60초** |

→ Render가 3배 더 오래 깨어있음!

---

## 📁 프로젝트 구조

```
lotto-render/
├── package.json        # Node 20.x, start 스크립트
├── render.yaml         # Render 자동 설정 (선택)
├── server/
│   ├── server.js       # 메인 서버
│   ├── cache.js        # 캐시 관리
│   ├── fetcher.js      # 데이터 수집
│   └── stats.js        # 통계 계산
├── public/
│   └── index.html      # 프론트엔드
└── cache/              # 캐시 저장소
```

---

## 🔧 환경 변수 (선택)

Render 대시보드 → Environment:

| Key | Value | 설명 |
|-----|-------|------|
| `NODE_ENV` | production | 프로덕션 모드 |
| `RATE_LIMIT` | 100 | 분당 요청 제한 |

---

## ⚡ 캐시 주의사항

### 재배포 시 캐시 초기화됨!
- Render Free는 디스크가 임시(ephemeral)
- 새 배포할 때마다 `cache/` 폴더 초기화
- **해결책:** 복권은 주 1회라 크게 문제 없음

### 캐시 영구 저장하려면 (유료)
```yaml
# render.yaml에 추가
disk:
  name: lotto-cache
  mountPath: /opt/render/project/src/cache
  sizeGB: 1
```
→ $0.25/GB/월 추가 비용

---

## ✅ 배포 체크리스트

- [ ] GitHub 저장소 생성
- [ ] 코드 push
- [ ] Render 계정 생성 (GitHub 로그인)
- [ ] New Web Service 생성
- [ ] 저장소 연결
- [ ] Free 플랜 선택
- [ ] 배포 완료 대기 (2-3분)
- [ ] `https://앱이름.onrender.com` 접속 테스트

---

## 🔗 최종 URL

```
https://YOUR-APP-NAME.onrender.com
```

예시:
```
https://lotto-calculator.onrender.com
https://lotto-prize-kr.onrender.com
```

---

## 🛠️ 문제 해결

### "Build failed"
- `package.json`의 Node 버전 확인 (`engines.node`)
- Render 로그에서 에러 확인

### 502 Bad Gateway
- 서버가 아직 시작 중
- 30~60초 기다린 후 새로고침

### 슬립에서 안 깨어남
- 최대 60초까지 기다려보기
- Render 대시보드에서 Manual Deploy

끝! 🎉
