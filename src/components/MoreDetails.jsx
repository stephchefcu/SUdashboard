import { useState } from 'react';
import { LuPlus } from 'react-icons/lu';

/**
 * Quick add: a new item's form shows only the essentials; everything else sits
 * behind "+ More details" until asked for. When editing (`open`), it's all shown.
 */
export default function MoreDetails({ open = false, children, label = 'More details', hint = 'optional, you can add these any time' }) {
  const [shown, setShown] = useState(false);
  if (open || shown) return children;
  return (
    <button type="button" className="ui-more-details" onClick={() => setShown(true)}>
      <LuPlus aria-hidden="true" /> {label}
      <span className="ui-optional"> — {hint}</span>
    </button>
  );
}
