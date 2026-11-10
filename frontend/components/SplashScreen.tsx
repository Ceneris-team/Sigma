'use client';

import { useState, useEffect, useRef } from 'react';

interface SplashScreenProps {
  /** Llamado una vez que la animación de salida terminó; el caller debe navegar aquí. */
  onComplete?: () => void;
}

export default function SplashScreen({ onComplete }: SplashScreenProps) {
  const [phase, setPhase] = useState<'loading' | 'transition' | 'exiting'>('loading');
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('transition'), 2200);
    // El shrink hacia la esquina dura 0.9s (ver .transition .splash-content); esperamos
    // a que termine antes de empezar el fade final, para no cortar la animación a mitad.
    const t2 = setTimeout(() => setPhase('exiting'), 2200 + 900);
    // El fade final (.exiting) dura 0.35s; recién ahí avisamos al caller para navegar,
    // así la siguiente pantalla no se monta sobre un splash todavía visible.
    const t3 = setTimeout(() => onCompleteRef.current?.(), 2200 + 900 + 350);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  return (
    <div className={`splash-root ${phase}`}>
      {/* Animated nebula background */}
      <div className="nebula-bg">
        <div className="nebula-orb orb-1" />
        <div className="nebula-orb orb-2" />
        <div className="nebula-orb orb-3" />
        <div className="nebula-orb orb-4" />
      </div>

      <div className="splash-content">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/sigma-logo.png"
          alt="SIGMA"
          className="splash-logo"
        />
        <h1 className="splash-title">
          {'S I G M A'.split('').map((char, i) => (
            <span key={i} className="title-letter" style={{ animationDelay: `${i * 0.08}s` }}>
              {char}
            </span>
          ))}
        </h1>
        <div className="splash-bar-container">
          <div className="loader" />
        </div>
        <p className="splash-text">Cargando sistema...</p>
      </div>

      <style jsx>{`
        .splash-root {
          position: fixed;
          inset: 0;
          z-index: 9999;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #0d1515;
          overflow: hidden;
          opacity: 1;
          transition: opacity 0.35s ease-in-out;
        }
        .splash-root.exiting {
          opacity: 0;
        }

        /* Nebula orbs */
        .nebula-bg {
          position: absolute; inset: 0;
          overflow: hidden;
          z-index: 0;
        }
        .nebula-orb {
          position: absolute;
          border-radius: 50%;
          filter: blur(80px);
          opacity: 0.6;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }
        .orb-1 {
          width: 600px; height: 600px;
          background: radial-gradient(circle, #0ea5e9 0%, #0369a1 40%, transparent 70%);
          top: -10%; left: 20%;
          animation: drift1 4s infinite alternate;
        }
        .orb-2 {
          width: 500px; height: 500px;
          background: radial-gradient(circle, #06b6d4 0%, #0e7490 40%, transparent 70%);
          bottom: -15%; right: 10%;
          animation: drift2 5s infinite alternate;
        }
        .orb-3 {
          width: 400px; height: 400px;
          background: radial-gradient(circle, #10b981 0%, #065f46 40%, transparent 70%);
          top: 30%; right: 30%;
          opacity: 0.35;
          animation: drift3 6s infinite alternate;
        }
        .orb-4 {
          width: 350px; height: 350px;
          background: radial-gradient(circle, #3b82f6 0%, #1e3a8a 40%, transparent 70%);
          bottom: 20%; left: 5%;
          opacity: 0.45;
          animation: drift4 4.5s infinite alternate;
        }
        @keyframes drift1 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(120px, -60px) scale(1.2); }
          100% { transform: translate(-80px, 80px) scale(0.9); }
        }
        @keyframes drift2 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-100px, 70px) scale(1.15); }
          100% { transform: translate(90px, -50px) scale(0.95); }
        }
        @keyframes drift3 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(80px, 90px) scale(1.25); }
          100% { transform: translate(-70px, -60px) scale(0.85); }
        }
        @keyframes drift4 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-90px, -80px) scale(1.2); }
          100% { transform: translate(100px, 60px) scale(0.9); }
        }

        /* Content */
        .splash-content {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
          transition: transform 0.9s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .transition .splash-content {
          transform: translate(-48vw, -44vh) scale(0.2);
        }

        .splash-logo {
          width: 220px;
          height: 220px;
          min-height: 220px;
          object-fit: contain;
          display: block;
          animation: logoFadeIn 0.8s ease-out both;
        }
        @keyframes logoFadeIn {
          0% { opacity: 0; transform: scale(0.8); }
          100% { opacity: 1; transform: scale(1); }
        }

        .splash-title {
          font-size: 36px;
          font-weight: 200;
          color: #fff;
          letter-spacing: 0.22em;
          margin: 0;
          display: flex;
        }
        .title-letter {
          display: inline-block;
          opacity: 0;
          animation: letterPop 0.4s ease-out forwards;
        }
        @keyframes letterPop {
          0% { opacity: 0; transform: translateY(12px); filter: blur(4px); }
          100% { opacity: 1; transform: translateY(0); filter: blur(0); }
        }

        .splash-bar-container {
          width: 250px;
          height: 20px;
          position: relative;
          display: flex;
          align-items: center;
        }
        .splash-bar-container::before {
          content: '';
          position: absolute;
          left: 0; right: 0;
          top: 50%;
          transform: translateY(-50%);
          height: 4px;
          background: rgba(255,255,255,0.08);
          border-radius: 2px;
        }
        .loader {
          width: 0;
          height: 4px;
          display: block;
          position: relative;
          background: #00bcd4;
          box-shadow: 0 0 10px rgba(0, 188, 212, 0.5);
          border-radius: 2px;
          box-sizing: border-box;
          animation: animFw 2.2s linear forwards;
        }
        .loader::after,
        .loader::before {
          content: '';
          width: 10px;
          height: 1px;
          background: #00bcd4;
          position: absolute;
          top: 9px;
          right: -2px;
          opacity: 0;
          transform: rotate(-45deg) translateX(0px);
          box-sizing: border-box;
          animation: coli1 0.3s linear infinite;
        }
        .loader::before {
          top: -5px;
          transform: rotate(45deg);
          animation: coli2 0.3s linear infinite;
        }
        @keyframes animFw {
          0% { width: 0; }
          100% { width: 100%; }
        }
        @keyframes coli1 {
          0% { transform: rotate(-45deg) translateX(0px); opacity: 0.7; }
          100% { transform: rotate(-45deg) translateX(-45px); opacity: 0; }
        }
        @keyframes coli2 {
          0% { transform: rotate(45deg) translateX(0px); opacity: 1; }
          100% { transform: rotate(45deg) translateX(-45px); opacity: 0.7; }
        }
        .splash-text {
          font-size: 12px;
          color: #64748b;
          margin: 0;
          letter-spacing: 0.05em;
          animation: fadeIn 0.6s ease-out 0.5s both;
        }
        @keyframes fadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }

        .transition .splash-bar-container,
        .transition .splash-text,
        .transition .splash-title {
          opacity: 0;
          transition: opacity 0.4s ease;
        }
      `}</style>
    </div>
  );
}
