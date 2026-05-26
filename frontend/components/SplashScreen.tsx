'use client';

export default function SplashScreen() {
  return (
    <div className="splash-root">
      <div className="splash-content">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/sigma-logo.png"
          alt="SIGMA"
          className="splash-logo"
        />
        <h1 className="splash-title">S I G M A</h1>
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
          background: #0a1628;
          background-image: radial-gradient(ellipse at center, rgba(6,182,212,0.12) 0%, rgba(10,22,40,0) 60%);
        }
        .splash-content {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
        }
        .splash-logo {
          width: 180px;
          height: 180px;
          min-height: 180px;
          object-fit: contain;
          display: block;
        }
        .splash-title {
          font-size: 32px;
          font-weight: 200;
          color: #fff;
          letter-spacing: 0.22em;
          margin: 0;
        }
        .splash-bar-container {
          width: 220px;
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
          animation: animFw 2.5s linear forwards;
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
        }
      `}</style>
    </div>
  );
}
