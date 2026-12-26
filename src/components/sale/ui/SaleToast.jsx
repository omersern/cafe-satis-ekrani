import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, TriangleAlert } from 'lucide-react';
import { mt, sm } from '../../ui/ui';

const DURATION_MS = 4500;

export default function SaleToast({ message, tone = 'error', onDismiss }) {
  const ref = useRef(null);
  const duration = tone === 'success' ? 2800 : DURATION_MS;

  useEffect(() => {
    if (!message) return undefined;
    // Açık pencerelerin de üstünde görünsün diye her mesajda en üst katmana alınır.
    if (ref.current?.showPopover) {
      if (ref.current.matches(':popover-open')) ref.current.hidePopover();
      ref.current.showPopover();
    }
    const timer = setTimeout(() => onDismiss?.(), duration);
    return () => clearTimeout(timer);
  }, [message, duration, onDismiss]);

  return (
    <div className="notes" ref={ref} popover="manual" role={tone === 'error' ? 'alert' : 'status'}>
      <AnimatePresence>
        {message && (
          <motion.div
            key={message}
            className="note"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: mt.duration.exit } }}
            transition={mt.spring.smooth}
            onClick={onDismiss}
          >
            {tone === 'success' ? <Check {...sm} /> : <TriangleAlert {...sm} />}
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
