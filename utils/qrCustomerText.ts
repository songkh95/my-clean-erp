/**
 * 고객 문의(QR) 화면의 기본 문구와 선택지. 회사가 설정에서 바꾸지 않았을 때 쓴다.
 * 개인정보 문구는 초안이다. 실제 공개 전에 회사가 확인해야 한다 (docs/QR_STICKER_PLAN.md 4.1).
 */

export type QrRequestType = 'toner' | 'as' | 'remote'
export type TonerColor = 'K' | 'C' | 'M' | 'Y' | 'W' | 'etc'

export const REQUEST_TYPE_LABEL: Record<QrRequestType, string> = {
  toner: '토너 배송',
  as: 'A/S 요청',
  remote: 'PC 원격 지원',
}

export const TONER_OPTIONS: { color: TonerColor; label: string }[] = [
  { color: 'K', label: '검정 (K)' },
  { color: 'C', label: '파랑 (C)' },
  { color: 'M', label: '빨강 (M)' },
  { color: 'Y', label: '노랑 (Y)' },
  { color: 'W', label: '폐토너 회수통' },
  { color: 'etc', label: '기타' },
]

export function tonerLabel(color: string): string {
  return TONER_OPTIONS.find((o) => o.color === color)?.label ?? color
}

export const DEFAULT_CONSENT_TEXT = [
  '수집 항목: 이름, 휴대폰 번호, 요청 내용, 첨부한 사진·영상',
  '이용 목적: 요청 접수와 처리, 처리 결과 안내',
  '보유 기간: 이름·연락처는 처리 완료 1년 후 삭제, 사진·영상은 처리 완료 7일 후(늦어도 접수 30일 후) 삭제',
  '동의하지 않을 수 있으며, 이 경우 온라인 접수 대신 전화로 요청해 주세요.',
].join('\n')

export const DEFAULT_PRIVACY_TEXT = [
  '1. 처리하는 개인정보',
  '이름, 휴대폰 번호, 요청 내용, 고객이 첨부한 사진·영상',
  '',
  '2. 처리 목적',
  '복합기·프린터 소모품 배송, 고장 수리, 원격 지원 요청의 접수와 처리, 처리 결과 안내',
  '',
  '3. 보유와 파기',
  '이름·연락처와 요청 내용은 처리 완료 1년 후 파기합니다. 사진·영상은 처리 완료 7일 후, 늦어도 접수 30일 후 삭제합니다. 관계 법령에서 보존을 정한 경우 그 기간 동안 보관합니다.',
  '',
  '4. 제3자 제공과 위탁',
  '개인정보를 제3자에게 제공하지 않습니다. 서비스 운영을 위해 클라우드 저장소(데이터베이스·파일 저장)를 이용합니다.',
  '',
  '5. 정보주체의 권리',
  '언제든 개인정보의 열람, 정정, 삭제, 처리 정지를 요구할 수 있습니다. 아래 고객센터로 연락해 주세요.',
].join('\n')
