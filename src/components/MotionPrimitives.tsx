import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import {
  DRAWER_VARIANTS,
  GHAIMA_EASE,
  MODAL_VARIANTS,
  PAGE_VARIANTS,
  REVEAL_VARIANTS,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  STEP_PANEL_VARIANTS,
} from '../lib/motion.ts';

export function PageTransition({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={PAGE_VARIANTS}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function RevealSection({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.section
      variants={REVEAL_VARIANTS}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.08 }}
      className={className}
    >
      {children}
    </motion.section>
  );
}

export function StaggerGrid({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.06 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div variants={STAGGER_ITEM} className={className}>
      {children}
    </motion.div>
  );
}

export function StepTransition({
  stepKey,
  children,
  className = '',
}: {
  stepKey: string | number;
  children: React.ReactNode;
  className?: string;
}) {
  const shouldReduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={stepKey}
        variants={shouldReduce ? undefined : STEP_PANEL_VARIANTS}
        initial={shouldReduce ? false : 'initial'}
        animate="animate"
        exit={shouldReduce ? undefined : 'exit'}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function AnimatedDrawer({
  open,
  children,
  className = '',
}: {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const shouldReduce = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={shouldReduce ? undefined : DRAWER_VARIANTS}
          initial={shouldReduce ? false : 'initial'}
          animate="animate"
          exit={shouldReduce ? undefined : 'exit'}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AnimatedModal({
  open,
  onClose,
  title,
  maxWidthClass = 'max-w-md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  const shouldReduce = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={shouldReduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={shouldReduce ? undefined : { opacity: 0 }}
          transition={{ duration: 0.16, ease: GHAIMA_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            variants={shouldReduce ? undefined : MODAL_VARIANTS}
            initial={shouldReduce ? false : 'initial'}
            animate="animate"
            exit={shouldReduce ? undefined : 'exit'}
            className={`w-full ${maxWidthClass} rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl`}
          >
            {title && (
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-950">{title}</h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ToastBanner({
  open,
  title,
  body,
  actionLabel,
  onAction,
  onDismiss,
}: {
  open: boolean;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  const shouldReduce = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={shouldReduce ? false : { opacity: 0, y: -14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={shouldReduce ? undefined : { opacity: 0, y: -10, scale: 0.97 }}
          transition={{ duration: 0.22, ease: GHAIMA_EASE }}
          className="fixed top-20 end-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-blue-200 bg-white p-3.5 shadow-xl"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-950">{title}</p>
              {body && <p className="mt-1 text-[11px] leading-relaxed text-slate-600 line-clamp-2">{body}</p>}
              {actionLabel && onAction && (
                <button
                  type="button"
                  onClick={onAction}
                  className="mt-2 text-[11px] font-bold text-blue-700 hover:underline"
                >
                  {actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function InteractiveSpotlightCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const shouldReduce = useReducedMotion();
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (shouldReduce || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      whileHover={shouldReduce ? undefined : { y: -2 }}
      transition={{ duration: 0.18, ease: GHAIMA_EASE }}
      className={`relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white transition-colors ${className}`}
    >
      {pos.active && !shouldReduce && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            background: `radial-gradient(280px circle at ${pos.x}px ${pos.y}px, rgba(0, 87, 217, 0.06), transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

export function MagneticButton({
  children,
  className = '',
  onClick,
  type = 'button',
  disabled = false,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const shouldReduce = useReducedMotion();
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (shouldReduce || disabled || !btnRef.current) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const rect = btnRef.current.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / rect.width) * 8;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / rect.height) * 6;
    setOffset({ x: dx, y: dy });
  };

  return (
    <motion.button
      ref={btnRef}
      type={type}
      disabled={disabled}
      onClick={onClick}
      onMouseMove={handleMove}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      animate={{ x: offset.x, y: offset.y }}
      whileTap={shouldReduce ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.16, ease: GHAIMA_EASE }}
      className={className}
    >
      {children}
    </motion.button>
  );
}
