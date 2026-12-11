'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getNewRequestCountAction } from '@/app/actions/customerRequests'
import styles from '@/app/home.module.css'

/** 홈 대시보드: 새 고객 요청 수 (docs/QR_STICKER_PLAN.md 3.4). 하루 넘게 접수 상태면 함께 알린다 */
export default function HomeRequestCard() {
  const [count, setCount] = useState<{ received: number; stale: number } | null>(null)

  useEffect(() => {
    let alive = true
    getNewRequestCountAction()
      .then((r) => {
        if (alive) setCount(r)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  return (
    <Link href="/service/requests" className={`${styles.card} ${styles.cardLink}`}>
      <div className={styles.cardLabel}>새 고객 요청</div>
      <div className={styles.cardValue}>
        {count ? count.received : '-'} <span className={styles.cardUnit}>건</span>
      </div>
      <div className={count && count.stale > 0 ? styles.cardHintWarn : styles.cardHint}>
        {count && count.stale > 0 ? `하루 넘게 접수 상태 ${count.stale}건` : 'QR 스티커로 들어온 요청'}
      </div>
    </Link>
  )
}
