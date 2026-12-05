"use client";

import React, { useRef, useEffect } from "react";

interface WaveformCanvasProps {
  ecgSignal: number[];
  ppgSignal: number[];
  isDarkMode: boolean;
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  ecgSignal,
  ppgSignal,
  isDarkMode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Tự động căn chỉnh độ phân giải canvas theo kích thước khung thực tế
    const rect = container.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;

    const width = canvas.width;
    const height = canvas.height;
    const halfHeight = height / 2;

    // 1. XÓA NỀN
    ctx.clearRect(0, 0, width, height);

    // 2. VẼ LƯỚI Ô VUÔNG Y TẾ (MEDICAL MONITOR GRID)
    ctx.strokeStyle = isDarkMode
      ? "rgba(30, 41, 59, 0.5)"
      : "rgba(226, 232, 240, 0.6)";
    ctx.lineWidth = 0.5;
    const gridSize = 15;

    ctx.beginPath();
    for (let x = 0; x < width; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 0; y < height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // 3. VẼ ĐƯỜNG VẠCH CHIA ĐÔI ECG / PPG
    ctx.strokeStyle = isDarkMode ? "#334155" : "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, halfHeight);
    ctx.lineTo(width, halfHeight);
    ctx.stroke();

    // 4. VẼ SÓNG ECG (Nửa trên - Màu Xanh Lá Neon)
    if (ecgSignal && ecgSignal.length > 0) {
      ctx.beginPath();
      ctx.strokeStyle = isDarkMode ? "#00FF66" : "#16a34a";
      ctx.lineWidth = 2;

      const step = width / (ecgSignal.length || 125);
      const minVal = Math.min(...ecgSignal);
      const maxVal = Math.max(...ecgSignal);
      const range = maxVal - minVal || 1;

      ecgSignal.forEach((val, idx) => {
        const x = idx * step;
        const normalizedY = ((val - minVal) / range) * (halfHeight - 24);
        const y = halfHeight - 12 - normalizedY;

        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // 5. VẼ SÓNG PPG / PLETH (Nửa dưới - Màu Xanh Cyan)
    if (ppgSignal && ppgSignal.length > 0) {
      ctx.beginPath();
      ctx.strokeStyle = isDarkMode ? "#00E5FF" : "#0284c7";
      ctx.lineWidth = 2;

      const step = width / (ppgSignal.length || 125);
      const minVal = Math.min(...ppgSignal);
      const maxVal = Math.max(...ppgSignal);
      const range = maxVal - minVal || 1;

      ppgSignal.forEach((val, idx) => {
        const x = idx * step;
        const normalizedY = ((val - minVal) / range) * (halfHeight - 24);
        const y = height - 12 - normalizedY;

        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }, [ecgSignal, ppgSignal, isDarkMode]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-black/60 rounded-lg border border-slate-700/60 overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />

      <div className="absolute top-1 left-2 text-[10px] font-black tracking-wider text-emerald-400 bg-black/40 px-1 rounded">
        ECG LEAD II
      </div>
      <div className="absolute top-[52%] left-2 text-[10px] font-black tracking-wider text-cyan-400 bg-black/40 px-1 rounded">
        PPG PLETH
      </div>
    </div>
  );
};
