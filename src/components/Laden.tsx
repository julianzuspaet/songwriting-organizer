import { Loader2 } from 'lucide-react';

export function Laden({ text }: { text: string }) {
  return (
    <div className="laden">
      <Loader2 size={16} className="dreht" /> {text}
    </div>
  );
}
