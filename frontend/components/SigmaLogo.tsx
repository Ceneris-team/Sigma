'use client';

import Image from 'next/image';

export default function SigmaLogo({ size = 34 }: { size?: number }) {
  return (
    <div className="sigma-logo-wrap" style={{ width: size, height: size }}>
      <Image
        src="/images/sigma-logo.jpg"
        alt="SIGMA"
        width={size}
        height={size}
        className="sigma-logo-img"
        priority
      />
      <div className="sigma-shimmer" />

      <style jsx>{`
        .sigma-logo-wrap {
          position: relative;
          border-radius: 9px;
          overflow: hidden;
          background: #0a1628;
          flex-shrink: 0;
        }
        .sigma-logo-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: block;
        }
        .sigma-shimmer {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            105deg,
            transparent 30%,
            rgba(255, 255, 255, 0.45) 45%,
            rgba(255, 255, 255, 0.6) 50%,
            rgba(255, 255, 255, 0.45) 55%,
            transparent 70%
          );
          transform: translateX(-150%);
          animation: shimmerSweep 2.5s ease-in-out infinite;
        }
        @keyframes shimmerSweep {
          0%, 40% { transform: translateX(-150%); }
          100% { transform: translateX(150%); }
        }
      `}</style>
    </div>
  );
}
