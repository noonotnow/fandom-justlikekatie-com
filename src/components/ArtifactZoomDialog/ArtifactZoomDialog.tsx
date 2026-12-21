import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import styles from './ArtifactZoomDialog.module.css';
import { FocusImg } from '../FocusImg/FocusImg';

interface ZoomImage {
  src: string;
  alt: string;
}

interface Props {
  title: string;
  subtitle?: string;
  images: ZoomImage[];
  footer?: ReactNode;
  singleImage?: boolean;
  onClose: () => void;
}

export const ArtifactZoomDialog: React.FC<Props> = ({
  title,
  subtitle,
  images,
  footer,
  singleImage = false,
  onClose,
}) => {
  const { t } = useLocale();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    requestAnimationFrame(() => closeRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  const composition = singleImage || images.length === 1
    ? styles.singleImage
    : images.length === 4
      ? styles.twoByTwo
      : images.length === 6
        ? styles.twoByThree
      : images.length === 12
        ? styles.fourByThree
        : styles.threeByThree;

  return (
    <div
      className={styles.backdrop}
      onMouseDown={event => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header>
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button ref={closeRef} type="button" aria-label={t('Close enlarged view', '关闭放大视图')} onClick={onClose}>×</button>
        </header>
        <div className={`${styles.visual} ${composition}`}>
          {images.slice(0, 12).map((image, index) => (
            singleImage
              ? <img key={`${image.src}:${index}`} src={image.src} alt={image.alt} />
              : <FocusImg key={`${image.src}:${index}`} src={image.src} alt="" />
          ))}
        </div>
        {footer && <footer>{footer}</footer>}
      </section>
    </div>
  );
};
