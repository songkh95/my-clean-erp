import Link from 'next/link'
import styles from './QrStaffScreen.module.css'

/**
 * 로그인하지 않은 사람이 QR을 찍었을 때. 고객 문의 화면은 3단계에서 연다 (docs/QR_STICKER_PLAN.md 3.1).
 * 이 화면은 거래처 정보를 하나도 보여주지 않는다.
 */
export default function QrGuestScreen({ code, unknown, preview = false }: { code: string; unknown: boolean; preview?: boolean }) {
  const loginHref = `/login?next=${encodeURIComponent(`/q/${code}`)}`
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{unknown ? '확인할 수 없는 QR' : '고객 요청'}</h1>
          <p className={styles.subtitle}>QR {code}</p>
        </div>
      </header>
      {preview ? (
        <p className={styles.preview}>
          직원 미리보기: 로그인하지 않은 고객에게 이렇게 보입니다. 고객 문의 화면은 다음 단계에서 만듭니다.
        </p>
      ) : null}
      {unknown ? (
        <p className={styles.note}>
          등록되지 않았거나 이 계정으로 볼 수 없는 QR입니다. 코드를 다시 확인해 주세요.
        </p>
      ) : (
        <p className={styles.note}>
          온라인 요청 접수를 준비하고 있습니다. 지금은 스티커에 적힌 고객센터로 전화해 주세요. 전화할 때 위 QR 코드를 알려 주시면 기계를 바로 찾을 수 있습니다.
        </p>
      )}
      <div className={styles.actions}>
        {preview ? (
          <Link href={`/q/${code}`} className={styles.linkBtn}>
            직원 화면으로 돌아가기
          </Link>
        ) : unknown ? (
          <Link href="/m/log" className={styles.linkBtn}>
            현장 일지로 가기
          </Link>
        ) : (
          <Link href={loginHref} className={styles.linkBtn}>
            직원 로그인
          </Link>
        )}
      </div>
    </div>
  )
}
