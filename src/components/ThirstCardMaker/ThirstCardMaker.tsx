import { useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { StarOfDayData } from '../../hooks/useStarOfDay';
import { buildExportPayload } from '../../utils/exportCanvas';
import { shareOrDownloadThirstCard } from '../../utils/thirstCardCanvas';
import { useLocale } from '../../i18n/LocaleProvider';
import { FocusImg } from '../FocusImg/FocusImg';
import { Toast } from '../Toast/Toast';
import styles from './ThirstCardMaker.module.css';

interface ThirstCardMakerProps {
  rawData: StarOfDayData;
  disabled?: boolean;
  onShareComplete?: () => void;
}

const proxied = (url: string) => (url.startsWith('/.netlify/functions/image-proxy?')
  ? url
  : `/.netlify/functions/image-proxy?url=${encodeURIComponent(url)}`);

/** Pick one photo from today's nine and turn it into a Thirst Trap Trading Card. */
export const ThirstCardMaker: React.FC<ThirstCardMakerProps> = ({ rawData, disabled = false, onShareComplete }) => {
  const { t } = useLocale();
  const results = useMemo(() => (buildExportPayload(rawData).chosen?.results ?? []).slice(0, 12), [rawData]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (results.length === 0) return null;

  // Radio group with a roving tab stop: Tab enters once, arrow keys move.
  const onOptionKey = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + results.length) % results.length;
    setHeroIndex(next);
    optionRefs.current[next]?.focus();
  };

  const make = async (action: 'share' | 'download') => {
    if (busy) return;
    setBusy(true);
    setToast(t('Printing your card…', '正在印制你的卡……'));
    try {
      const outcome = await shareOrDownloadThirstCard(rawData, { heroIndex }, action);
      setToast(outcome === 'shared' ? t('Shared ✓', '分享成功 ✓') : t('Thirst Card downloaded ✓', '心动集换卡已下载 ✓'));
      if (outcome === 'shared') onShareComplete?.();
    } catch (error) {
      setToast(error instanceof Error ? error.message : t('The card could not be made. Try again.', '卡片生成失败，请重试。'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.maker} aria-labelledby="thirst-card-maker-title">
      <h3 id="thirst-card-maker-title">{t('♡ Make a Thirst Card', '♡ 做一张心动集换卡')}</h3>
      <p>{t('Pick your favourite photo from today’s nine. The card gets the vibe’s thirst stats, moves and today’s rarity.', '从今日九张中选出你最爱的一张，卡片会带上这个氛围的心动数值、招式和今日稀有度。')}</p>
      <div className={styles.picker} role="radiogroup" aria-label={t('Card photo', '卡片图片')}>
        {results.map((result, index) => (
          <button
            key={`${result.thumbnail}:${index}`}
            type="button"
            role="radio"
            aria-checked={heroIndex === index}
            tabIndex={heroIndex === index ? 0 : -1}
            ref={element => { optionRefs.current[index] = element; }}
            onKeyDown={event => onOptionKey(event, index)}
            aria-label={t(`Photo ${index + 1}`, `第 ${index + 1} 张`)}
            className={styles.option}
            onClick={() => setHeroIndex(index)}
          >
            <FocusImg src={proxied(result.thumbnail)} focusSource={result.thumbnail} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || disabled} onClick={() => void make('share')}>
          {t('Share Thirst Card', '分享心动集换卡')}
        </button>
        <button type="button" className={styles.secondary} disabled={busy || disabled} onClick={() => void make('download')}>
          {t('Download Thirst Card', '下载心动集换卡')}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </section>
  );
};
