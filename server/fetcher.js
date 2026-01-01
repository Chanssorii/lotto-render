/**
 * 데이터 수집 모듈
 * 
 * 역할:
 * 1. 동행복권 API 호출
 * 2. 웹 스크래핑 (2~5등 정보)
 * 3. 배치 수집 (병렬 처리)
 */

const iconv = require('iconv-lite');

class LottoFetcher {
    constructor(cache) {
        this.cache = cache;
        this.pendingRequests = new Map(); // 중복 요청 방지
    }

    /**
     * EUC-KR 페이지 가져오기
     */
    async fetchWithEncoding(url) {
        const response = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
        });
        const buffer = await response.arrayBuffer();
        return iconv.decode(Buffer.from(buffer), 'EUC-KR');
    }

    /**
     * 금액 문자열 파싱
     */
    parseAmount(str) {
        if (!str) return 0;
        return parseInt(str.replace(/[^0-9]/g, ''), 10) || 0;
    }

    /**
     * HTML에서 당첨 정보 파싱
     */
    parsePrizes(html) {
        const prizes = {};
        
        for (let rank = 1; rank <= 5; rank++) {
            const patterns = [
                new RegExp(`\\|\\s*${rank}등\\s*\\|[^|]*\\*\\*([\\d,]+)원\\*\\*[^|]*\\|\\s*([\\d,]+)[^|]*\\|\\s*([\\d,]+)원`, 'i'),
                new RegExp(`${rank}등[^\\d]*?([\\d,]+)원[^\\d]*?([\\d,]+)[^\\d원]*?([\\d,]+)원`, 'i'),
                new RegExp(`>${rank}등<[\\s\\S]*?>([\\d,]+)원<[\\s\\S]*?>([\\d,]+)<[\\s\\S]*?>([\\d,]+)원<`, 'i')
            ];

            for (const pattern of patterns) {
                const match = html.match(pattern);
                if (match) {
                    const totalPrize = this.parseAmount(match[1]);
                    const winners = this.parseAmount(match[2]);
                    const perPerson = this.parseAmount(match[3]);
                    if (totalPrize > 0 && winners > 0 && perPerson > 0) {
                        prizes[rank] = { totalPrize, winners, perPerson };
                        break;
                    }
                }
            }
        }

        return { success: Object.keys(prizes).length >= 1, prizes };
    }

    /**
     * 단일 회차 데이터 가져오기
     */
    async fetchRound(round, skipCache = false) {
        // 1. 캐시 확인
        if (!skipCache && this.cache) {
            const cached = this.cache.get(round);
            if (cached) {
                return { ...cached, fromCache: true };
            }
        }

        // 2. 중복 요청 방지 (동일 회차 동시 요청 시)
        if (this.pendingRequests.has(round)) {
            return this.pendingRequests.get(round);
        }

        // 3. API 호출
        const fetchPromise = (async () => {
            try {
                // 기본 API
                const apiUrl = `https://www.dhlottery.co.kr/common.do?method=getLottoNumber&drwNo=${round}`;
                const apiResponse = await fetch(apiUrl, {
                    headers: { 'User-Agent': 'Mozilla/5.0' }
                });
                const apiData = await apiResponse.json();

                if (apiData.returnValue !== 'success') {
                    throw new Error(`${round}회차 데이터 없음`);
                }

                // 웹 스크래핑 (2~5등)
                let prizes = {
                    1: {
                        totalPrize: apiData.firstAccumamnt,
                        winners: apiData.firstPrzwnerCo,
                        perPerson: apiData.firstWinamnt
                    }
                };
                let scrapingSuccess = false;

                try {
                    const webUrl = `https://dhlottery.co.kr/gameResult.do?method=byWin&drwNo=${round}`;
                    const webHtml = await this.fetchWithEncoding(webUrl);
                    const parsed = this.parsePrizes(webHtml);
                    
                    if (parsed.success && Object.keys(parsed.prizes).length >= 3) {
                        prizes = parsed.prizes;
                        scrapingSuccess = true;
                    }
                } catch (e) {
                    // 스크래핑 실패 시 1등만 사용
                }

                const result = {
                    returnValue: 'success',
                    drwNo: apiData.drwNo,
                    drwNoDate: apiData.drwNoDate,
                    drwtNo1: apiData.drwtNo1,
                    drwtNo2: apiData.drwtNo2,
                    drwtNo3: apiData.drwtNo3,
                    drwtNo4: apiData.drwtNo4,
                    drwtNo5: apiData.drwtNo5,
                    drwtNo6: apiData.drwtNo6,
                    bnusNo: apiData.bnusNo,
                    totSellamnt: apiData.totSellamnt,
                    firstWinamnt: apiData.firstWinamnt,
                    firstPrzwnerCo: apiData.firstPrzwnerCo,
                    firstAccumamnt: apiData.firstAccumamnt,
                    prizes,
                    scrapingSuccess
                };

                // 캐시에 저장
                if (this.cache) {
                    this.cache.set(round, result);
                }

                return result;

            } finally {
                this.pendingRequests.delete(round);
            }
        })();

        this.pendingRequests.set(round, fetchPromise);
        return fetchPromise;
    }

    /**
     * 여러 회차 배치 수집 (최적화된 병렬 처리)
     */
    async fetchMultiple(rounds, onProgress = null) {
        const BATCH_SIZE = 10; // 동시 요청 수 (서버 부하 고려)
        const results = [];
        let completed = 0;

        // 캐시에서 먼저 확인
        const toFetch = [];
        for (const round of rounds) {
            const cached = this.cache?.get(round);
            if (cached) {
                results.push(cached);
                completed++;
            } else {
                toFetch.push(round);
            }
        }

        // 캐시 히트 보고
        if (onProgress && completed > 0) {
            onProgress(completed, rounds.length, `캐시에서 ${completed}개 로드`);
        }

        // 나머지 배치 처리
        for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
            const batch = toFetch.slice(i, i + BATCH_SIZE);
            
            const batchResults = await Promise.allSettled(
                batch.map(round => this.fetchRound(round))
            );

            for (const result of batchResults) {
                if (result.status === 'fulfilled' && result.value) {
                    results.push(result.value);
                }
                completed++;
            }

            if (onProgress) {
                onProgress(completed, rounds.length);
            }

            // 요청 간 딜레이 (서버 부하 방지)
            if (i + BATCH_SIZE < toFetch.length) {
                await new Promise(r => setTimeout(r, 100));
            }
        }

        // 캐시 파일 저장
        if (this.cache && toFetch.length > 0) {
            this.cache.saveToFile();
        }

        return results;
    }

    /**
     * 최신 회차 번호 가져오기
     */
    async getLatestRound() {
        const startDate = new Date('2002-12-07');
        const today = new Date();
        return Math.floor((today - startDate) / (7 * 24 * 60 * 60 * 1000)) + 1;
    }
}

module.exports = LottoFetcher;
