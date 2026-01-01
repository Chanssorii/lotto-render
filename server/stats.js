/**
 * 통계 계산 모듈
 * 
 * 역할:
 * 1. 세금 계산
 * 2. 역대 통계 계산 (최고/최저/평균)
 * 3. 회차 특징 분석
 */

class LottoStats {
    constructor() {
        this.TAX_THRESHOLD = 300000000;  // 3억
        this.TAX_FREE_LIMIT = 2000000;   // 200만
        this.LOW_TAX_RATE = 0.22;
        this.HIGH_TAX_RATE = 0.33;
    }

    /**
     * 세금 계산
     */
    calculateTax(amount) {
        if (amount <= 0) return { tax: 0, netAmount: 0 };
        if (amount <= this.TAX_FREE_LIMIT) return { tax: 0, netAmount: amount };

        let tax;
        if (amount <= this.TAX_THRESHOLD) {
            tax = Math.floor(amount * this.LOW_TAX_RATE);
        } else {
            tax = Math.floor(this.TAX_THRESHOLD * this.LOW_TAX_RATE) +
                  Math.floor((amount - this.TAX_THRESHOLD) * this.HIGH_TAX_RATE);
        }

        return { tax, netAmount: amount - tax };
    }

    /**
     * 역대 통계 계산
     * 
     * @param {Array} dataArray - 회차 데이터 배열
     * @param {number} count - 최근 N회차 기준
     * @returns {Object} 통계 객체
     */
    calculateHistoricalStats(dataArray, count = 10) {
        if (!dataArray || dataArray.length === 0) return null;

        // 회차 번호 기준 내림차순 정렬 후 최근 N개 선택
        const sortedData = [...dataArray]
            .filter(d => d && d.drwNo)
            .sort((a, b) => b.drwNo - a.drwNo);
        
        const targetData = sortedData.slice(0, Math.min(count, sortedData.length));

        if (targetData.length === 0) return null;

        // 각 회차별 통계 계산
        const statsPerRound = targetData.map(d => {
            const prizeInfo = d.prizes?.[1] || {
                winners: d.firstPrzwnerCo,
                perPerson: d.firstWinamnt
            };
            
            const { netAmount } = this.calculateTax(prizeInfo.perPerson);

            return {
                round: d.drwNo,
                date: d.drwNoDate,
                winners: prizeInfo.winners,
                prizeBeforeTax: prizeInfo.perPerson,
                netAmount
            };
        });

        // 최고/최저/평균 계산
        const max = statsPerRound.reduce((m, c) => c.netAmount > m.netAmount ? c : m);
        const min = statsPerRound.reduce((m, c) => c.netAmount < m.netAmount ? c : m);
        
        const totalNetAmount = statsPerRound.reduce((sum, s) => sum + s.netAmount, 0);
        const average = Math.floor(totalNetAmount / statsPerRound.length);
        
        const totalWinners = statsPerRound.reduce((sum, s) => sum + s.winners, 0);
        const avgWinners = totalWinners / statsPerRound.length;

        return {
            max,
            min,
            average,
            avgWinners,
            totalRounds: statsPerRound.length,
            calculatedAt: Date.now()
        };
    }

    /**
     * 회차 특징 자동 요약 생성
     * 
     * 우선순위:
     * 1. 역대 최고 실수령액
     * 2. 역대 최저 실수령액
     * 3. 당첨자 1명 (독식)
     * 4. 당첨자가 평균의 2배 이상
     * 5. 평균 ±10% (평균적)
     * 6. 평균보다 높음
     * 7. 평균보다 낮음
     */
    generateSummary(roundData, stats) {
        if (!roundData || !stats) return null;

        const prizeInfo = roundData.prizes?.[1] || {
            winners: roundData.firstPrzwnerCo,
            perPerson: roundData.firstWinamnt
        };

        const { netAmount } = this.calculateTax(prizeInfo.perPerson);
        const winners = prizeInfo.winners;
        const ratio = netAmount / stats.average;
        const winnersRatio = winners / stats.avgWinners;

        // 금액 포맷팅
        const formatBillion = (amt) => {
            const b = amt / 100000000;
            return b >= 1 ? `${b.toFixed(1)}억원` : `${Math.round(amt / 10000).toLocaleString()}만원`;
        };

        // 조건 1: 역대 최고
        if (roundData.drwNo === stats.max.round) {
            return {
                type: 'best',
                emoji: '🏆',
                message: `이 회차는 역대 최고 1등 실수령액을 기록한 회차입니다! 당첨자 ${winners}명이 각각 약 ${formatBillion(netAmount)}을 수령했습니다.`
            };
        }

        // 조건 2: 역대 최저
        if (roundData.drwNo === stats.min.round) {
            return {
                type: 'worst',
                emoji: '📉',
                message: `이 회차는 역대 최저 1등 실수령액을 기록했습니다. 당첨자가 ${winners}명으로 많아 1인당 금액이 낮았습니다.`
            };
        }

        // 조건 3: 독식
        if (winners === 1) {
            return {
                type: 'solo',
                emoji: '🎯',
                message: `1등 당첨자가 단 1명이라 역대급 실수령액을 기록했습니다! 약 ${formatBillion(netAmount)}을 혼자 가져갔습니다.`
            };
        }

        // 조건 4: 당첨자 2배 이상
        if (winnersRatio >= 2) {
            return {
                type: 'crowded',
                emoji: '👥',
                message: `이 회차는 1등 당첨자가 ${winners}명으로 평균(${Math.round(stats.avgWinners)}명)의 ${winnersRatio.toFixed(1)}배나 되어, 실수령액이 평균보다 낮았습니다.`
            };
        }

        // 조건 5: 평균 수준
        if (ratio >= 0.9 && ratio <= 1.1) {
            return {
                type: 'average',
                emoji: '📊',
                message: `이 회차는 평균적인 수준의 1등 실수령액(약 ${formatBillion(netAmount)})을 기록했습니다.`
            };
        }

        // 조건 6: 평균보다 높음
        if (ratio > 1.1) {
            const pct = Math.round((ratio - 1) * 100);
            return {
                type: 'above',
                emoji: '📈',
                message: `이 회차는 1등 실수령액이 평균보다 ${pct}% 높았습니다. 당첨자 ${winners}명이 각각 약 ${formatBillion(netAmount)}을 수령했습니다.`
            };
        }

        // 조건 7: 평균보다 낮음
        const pct = Math.round((1 - ratio) * 100);
        return {
            type: 'below',
            emoji: '📉',
            message: `이 회차는 1등 실수령액이 평균보다 ${pct}% 낮았습니다. 당첨자가 ${winners}명으로 다소 많았기 때문입니다.`
        };
    }
}

module.exports = LottoStats;
