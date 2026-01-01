/**
 * 로또 계산기 서버 v4.1 (배포용)
 * 
 * 추가된 보안/안정성 기능:
 * - Rate Limiting (IP당 100요청/분)
 * - 입력값 검증
 * - 보안 헤더
 * - 에러 핸들링
 * - Graceful Shutdown
 */

const express = require('express');
const cors = require('cors');
const path = require('path');

const LottoCache = require('./cache');
const LottoFetcher = require('./fetcher');
const LottoStats = require('./stats');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== 보안 미들웨어 =====

// 1. 요청 크기 제한
app.use(express.json({ limit: '10kb' }));

// 2. CORS
app.use(cors({
    origin: process.env.ALLOWED_ORIGIN || '*',
    methods: ['GET'],
    optionsSuccessStatus: 200
}));

// 3. 보안 헤더
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
});

// 4. Rate Limiting
const requestCounts = new Map();
const RATE_LIMIT = parseInt(process.env.RATE_LIMIT) || 100;
const RATE_WINDOW = 60000;

app.use((req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    const now = Date.now();
    
    if (!requestCounts.has(ip)) {
        requestCounts.set(ip, { count: 1, resetTime: now + RATE_WINDOW });
    } else {
        const record = requestCounts.get(ip);
        if (now > record.resetTime) {
            record.count = 1;
            record.resetTime = now + RATE_WINDOW;
        } else {
            record.count++;
            if (record.count > RATE_LIMIT) {
                return res.status(429).json({ 
                    error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',
                    retryAfter: Math.ceil((record.resetTime - now) / 1000)
                });
            }
        }
    }
    next();
});

// 메모리 정리 (1시간마다)
setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of requestCounts) {
        if (now > record.resetTime) requestCounts.delete(ip);
    }
}, 3600000);

// ===== 모듈 초기화 =====
const cache = new LottoCache(path.join(__dirname, '../cache'));
const fetcher = new LottoFetcher(cache);
const stats = new LottoStats();

// ===== 정적 파일 =====
app.use(express.static(path.join(__dirname, '../public')));

// ===== 입력값 검증 =====
function validateRound(round, latestRound) {
    const num = parseInt(round);
    if (isNaN(num) || num < 1) {
        return { valid: false, error: '유효한 회차 번호를 입력하세요. (1 이상의 숫자)' };
    }
    if (latestRound && num > latestRound) {
        return { valid: false, error: `아직 추첨되지 않은 회차입니다. (최신: ${latestRound}회)` };
    }
    return { valid: true, value: num };
}

function validateCount(count) {
    const num = parseInt(count) || 10;
    if (num < 1) return 1;
    if (num > 500) return 500;
    return num;
}

// ===== API 엔드포인트 =====

// 단일 회차 조회
app.get('/api/lotto/:round', async (req, res) => {
    try {
        const latestRound = await fetcher.getLatestRound();
        const validation = validateRound(req.params.round, latestRound);
        
        if (!validation.valid) {
            return res.status(400).json({ returnValue: 'fail', error: validation.error });
        }

        const data = await fetcher.fetchRound(validation.value);
        res.json(data);
    } catch (error) {
        console.error(`[ERROR] /api/lotto/${req.params.round}:`, error.message);
        res.status(500).json({ returnValue: 'fail', error: '서버 오류가 발생했습니다.' });
    }
});

// 벌크 조회
app.get('/api/bulk', async (req, res) => {
    try {
        const latestRound = await fetcher.getLatestRound();
        const validation = validateRound(req.query.start || latestRound, latestRound);
        
        if (!validation.valid) {
            return res.status(400).json({ success: false, error: validation.error });
        }

        const start = validation.value;
        const count = validateCount(req.query.count);
        
        const rounds = [];
        for (let i = 0; i < count; i++) {
            if (start - i >= 1) rounds.push(start - i);
        }

        const data = await fetcher.fetchMultiple(rounds);
        res.json({ success: true, count: data.length, cacheSize: cache.size, data });
    } catch (error) {
        console.error('[ERROR] /api/bulk:', error.message);
        res.status(500).json({ success: false, error: '서버 오류가 발생했습니다.' });
    }
});

// 통계 조회
app.get('/api/stats', async (req, res) => {
    try {
        const count = validateCount(req.query.count);
        const latestRound = await fetcher.getLatestRound();

        let cachedStats = cache.loadStats(count);
        const needsRecalc = !cachedStats || (Date.now() - cachedStats.calculatedAt > 3600000);

        if (needsRecalc) {
            const rounds = [];
            for (let i = 0; i < count; i++) {
                if (latestRound - i >= 1) rounds.push(latestRound - i);
            }
            const data = await fetcher.fetchMultiple(rounds);
            cachedStats = stats.calculateHistoricalStats(data, count);
            cache.saveStats(count, cachedStats);
        }

        res.json({ success: true, count, stats: cachedStats, cacheSize: cache.size });
    } catch (error) {
        console.error('[ERROR] /api/stats:', error.message);
        res.status(500).json({ success: false, error: '서버 오류가 발생했습니다.' });
    }
});

// 최신 회차
app.get('/api/latest/round', async (req, res) => {
    try {
        const latestRound = await fetcher.getLatestRound();
        res.json({ latestRound, cacheSize: cache.size });
    } catch (error) {
        res.status(500).json({ error: '서버 오류가 발생했습니다.' });
    }
});

// 캐시 상태
app.get('/api/cache/status', (req, res) => {
    res.json({
        size: cache.size,
        cachedRounds: cache.getCachedRounds().slice(0, 20),
        oldestCached: cache.getCachedRounds().slice(-1)[0],
        newestCached: cache.getCachedRounds()[0]
    });
});

// 헬스체크
app.get('/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        cacheSize: cache.size
    });
});

// 404 처리
app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: '존재하지 않는 API입니다.' });
    }
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// 전역 에러 핸들러
app.use((err, req, res, next) => {
    console.error('[FATAL]', err);
    res.status(500).json({ error: '서버 오류가 발생했습니다.' });
});

// ===== 서버 시작 =====
const server = app.listen(PORT, '0.0.0.0', () => {
    console.log('╔════════════════════════════════════════════════╗');
    console.log('║  🎱 로또 계산기 서버 v4.1 (배포용)             ║');
    console.log('╠════════════════════════════════════════════════╣');
    console.log(`║  🌐 서버: http://0.0.0.0:${PORT}                   ║`);
    console.log(`║  💾 캐시: ${String(cache.size).padEnd(3)}개 회차 로드됨                 ║`);
    console.log(`║  🔒 Rate Limit: ${RATE_LIMIT}req/min                 ║`);
    console.log('╚════════════════════════════════════════════════╝');
});

// Graceful shutdown
function shutdown(signal) {
    console.log(`\n[${signal}] 서버 종료 중...`);
    cache.saveToFile();
    server.close(() => {
        console.log('✅ 서버 종료 완료');
        process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
