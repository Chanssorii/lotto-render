/**
 * 캐시 관리 모듈
 * 
 * 역할:
 * 1. 메모리 캐시 (1차) - 빠른 응답
 * 2. 파일 캐시 (2차) - 서버 재시작 후에도 유지
 * 3. 캐시 무효화 - 당일 회차는 갱신 가능
 */

const fs = require('fs');
const path = require('path');

class LottoCache {
    constructor(cacheDir = './cache') {
        this.cacheDir = cacheDir;
        this.memoryCache = new Map();  // 메모리 캐시 (1차)
        this.cacheFile = path.join(cacheDir, 'lotto-data.json');
        this.statsFile = path.join(cacheDir, 'lotto-stats.json');
        
        // 캐시 디렉토리 생성
        if (!fs.existsSync(cacheDir)) {
            fs.mkdirSync(cacheDir, { recursive: true });
        }
        
        // 파일 캐시 로드
        this.loadFromFile();
    }

    /**
     * 파일에서 캐시 로드 (서버 시작 시)
     */
    loadFromFile() {
        try {
            if (fs.existsSync(this.cacheFile)) {
                const data = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
                Object.entries(data).forEach(([round, value]) => {
                    this.memoryCache.set(parseInt(round), value);
                });
                console.log(`[캐시] 파일에서 ${this.memoryCache.size}개 회차 로드됨`);
            }
        } catch (error) {
            console.error('[캐시] 파일 로드 실패:', error.message);
        }
    }

    /**
     * 캐시를 파일에 저장 (주기적 또는 종료 시)
     */
    saveToFile() {
        try {
            const data = Object.fromEntries(this.memoryCache);
            fs.writeFileSync(this.cacheFile, JSON.stringify(data, null, 2));
            console.log(`[캐시] 파일에 ${this.memoryCache.size}개 회차 저장됨`);
        } catch (error) {
            console.error('[캐시] 파일 저장 실패:', error.message);
        }
    }

    /**
     * 단일 회차 데이터 가져오기
     */
    get(round) {
        return this.memoryCache.get(round) || null;
    }

    /**
     * 단일 회차 데이터 저장
     */
    set(round, data) {
        this.memoryCache.set(round, {
            ...data,
            cachedAt: Date.now()
        });
    }

    /**
     * 여러 회차 데이터 한번에 가져오기
     */
    getMultiple(rounds) {
        const result = { hits: [], misses: [] };
        
        for (const round of rounds) {
            const cached = this.get(round);
            if (cached) {
                result.hits.push(cached);
            } else {
                result.misses.push(round);
            }
        }
        
        return result;
    }

    /**
     * 여러 회차 데이터 한번에 저장
     */
    setMultiple(dataArray) {
        for (const data of dataArray) {
            if (data && data.drwNo) {
                this.set(data.drwNo, data);
            }
        }
        // 자동 저장 (10개 이상 추가 시)
        if (dataArray.length >= 10) {
            this.saveToFile();
        }
    }

    /**
     * 캐시 크기
     */
    get size() {
        return this.memoryCache.size;
    }

    /**
     * 캐시된 회차 목록 (정렬됨)
     */
    getCachedRounds() {
        return Array.from(this.memoryCache.keys()).sort((a, b) => b - a);
    }

    /**
     * 최신 회차인지 확인 (당일은 캐시 무효화 가능)
     */
    isStale(round, latestRound) {
        // 최신 회차는 1시간 후 갱신 가능
        const cached = this.get(round);
        if (!cached) return true;
        
        if (round === latestRound) {
            const oneHour = 60 * 60 * 1000;
            return Date.now() - cached.cachedAt > oneHour;
        }
        
        // 과거 회차는 영구 캐시
        return false;
    }

    /**
     * 사전 계산된 통계 저장
     */
    saveStats(count, stats) {
        try {
            let allStats = {};
            if (fs.existsSync(this.statsFile)) {
                allStats = JSON.parse(fs.readFileSync(this.statsFile, 'utf8'));
            }
            allStats[count] = {
                ...stats,
                calculatedAt: Date.now()
            };
            fs.writeFileSync(this.statsFile, JSON.stringify(allStats, null, 2));
        } catch (error) {
            console.error('[캐시] 통계 저장 실패:', error.message);
        }
    }

    /**
     * 사전 계산된 통계 로드
     */
    loadStats(count) {
        try {
            if (fs.existsSync(this.statsFile)) {
                const allStats = JSON.parse(fs.readFileSync(this.statsFile, 'utf8'));
                return allStats[count] || null;
            }
        } catch (error) {
            console.error('[캐시] 통계 로드 실패:', error.message);
        }
        return null;
    }
}

module.exports = LottoCache;
