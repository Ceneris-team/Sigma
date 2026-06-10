'use client';

import { Suspense } from 'react';
import { AgentesQuimicosCampoForm } from '../components/AgentesQuimicosCampoForm';
import { CONFIG_SILICE } from '../agentes-quimicos-campo.config';

export default function SilicePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <AgentesQuimicosCampoForm config={CONFIG_SILICE} />
    </Suspense>
  );
}
