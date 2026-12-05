"use client";

import React, { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import {
  Activity,
  Heart,
  Wind,
  Droplets,
  Wifi,
  Cpu,
  AlertTriangle,
} from "lucide-react";

const BACKEND_URL = "http://192.168.137.1:5000";
const MAX_POINTS = 450; // Hiển thị 450 điểm mẫu (~4-5 nhịp tim) khớp 1:1 với Simulator

interface PatientData {
  patient_id: string;
  bed_label: string;
  source_type: string;
  hr: number | null;
  spo2: number | null;
  resp: number | null;
  priority: string;
  ai_result: string;
  ecg_buffer: number[];
  ppg_buffer: number[];
  last_update: number;
}

const INITIAL_BEDS: Record<string, PatientData> = {
  BED_01: {
    patient_id: "RS232_BED_01_REAL",
    bed_label: "GIƯỜNG 01",
    source_type: "RS232 UART",
    hr: null,
    spo2: null,
    resp: null,
    priority: "INFO",
    ai_result: "WAITING...",
    ecg_buffer: [],
    ppg_buffer: [],
    last_update: 0,
  },
  BED_02: {
    patient_id: "Wifi_BED_02_SIM_NORMAL",
    bed_label: "GIƯỜNG 02",
    source_type: "Wi-Fi :8081",
    hr: null,
    spo2: null,
    resp: null,
    priority: "INFO",
    ai_result: "WAITING...",
    ecg_buffer: [],
    ppg_buffer: [],
    last_update: 0,
  },
  BED_03: {
    patient_id: "Wifi_BED_03_SIM_NORMAL",
    bed_label: "GIƯỜNG 03",
    source_type: "Wi-Fi :8082",
    hr: null,
    spo2: null,
    resp: null,
    priority: "INFO",
    ai_result: "WAITING...",
    ecg_buffer: [],
    ppg_buffer: [],
    last_update: 0,
  },
  BED_04: {
    patient_id: "Wifi_BED_04_SIM_NORMAL",
    bed_label: "GIƯỜNG 04",
    source_type: "Wi-Fi :8083",
    hr: null,
    spo2: null,
    resp: null,
    priority: "INFO",
    ai_result: "WAITING...",
    ecg_buffer: [],
    ppg_buffer: [],
    last_update: 0,
  },
};

function parseSignalArray(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return raw.map(Number).filter((n) => !Number.isNaN(n));
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => !Number.isNaN(n));
  }
  return [];
}

function WaveformCanvas({
  ecgData,
  ppgData,
  isCritical,
}: {
  ecgData: number[];
  ppgData: number[];
  isCritical: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const width = rect.width;
    const height = rect.height;
    const halfHeight = height / 2;

    // 1. Nền tối chuẩn thiết bị y tế
    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, width, height);

    // 2. Vẽ lưới ô vuông y tế (Grid)
    ctx.strokeStyle = "rgba(30, 58, 95, 0.28)";
    ctx.lineWidth = 0.8;
    const gridSize = 20;

    for (let x = 0; x < width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Đường phân cách giữa kênh ECG và kênh PPG
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, halfHeight);
    ctx.lineTo(width, halfHeight);
    ctx.stroke();

    // Nhãn kênh sóng
    ctx.font = "bold 11px monospace";
    ctx.fillStyle = isCritical ? "#f87171" : "#22c55e";
    ctx.fillText("II  ECG LEAD II (1mV)", 10, 16);

    ctx.fillStyle = "#06b6d4";
    ctx.fillText("PLETH  SpO2 PPG", 10, halfHeight + 16);

    const drawChannel = (
      data: number[],
      topOffset: number,
      channelHeight: number,
      color: string,
      glowColor: string,
      fixedMin: number,
      fixedMax: number,
    ) => {
      if (!data || data.length < 2) return;

      const dataMin = Math.min(...data);
      const dataMax = Math.max(...data);
      // Nếu biên độ thực tế vượt khung chuẩn, tự động nới biên để không bị cắt đỉnh sóng
      const minVal = dataMin < fixedMin ? dataMin : fixedMin;
      const maxVal = dataMax > fixedMax ? dataMax : fixedMax;
      const range = maxVal - minVal || 1;

      const padding = channelHeight * 0.16;
      const drawHeight = channelHeight - padding * 2;
      const stepX = width / (MAX_POINTS - 1);

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 6;

      ctx.beginPath();
      data.forEach((val, idx) => {
        const x = idx * stepX;
        const normalized = (val - minVal) / range;
        const y = topOffset + channelHeight - padding - normalized * drawHeight;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Điểm sáng đầu bút vẽ (Sweep dot)
      const lastIdx = data.length - 1;
      const lastX = lastIdx * stepX;
      const lastNorm = (data[lastIdx] - minVal) / range;
      const lastY = topOffset + channelHeight - padding - lastNorm * drawHeight;

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Kênh 1: ECG Lead II (Khung chuẩn -0.8 đến 1.8 mV giống Simulator)
    drawChannel(
      ecgData,
      0,
      halfHeight,
      isCritical ? "#ef4444" : "#22c55e",
      isCritical ? "rgba(239, 68, 68, 0.6)" : "rgba(34, 197, 94, 0.5)",
      -0.8,
      1.8,
    );

    // Kênh 2: PPG Pleth (Khung chuẩn 0.1 đến 1.0 giống Simulator)
    drawChannel(
      ppgData,
      halfHeight,
      halfHeight,
      "#06b6d4",
      "rgba(6, 182, 212, 0.5)",
      0.1,
      1.0,
    );
  }, [ecgData, ppgData, isCritical]);

  return (
    <div className="relative w-full h-[250px] rounded-xl overflow-hidden border border-slate-800/90 shadow-inner bg-[#060b14]">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}

export default function PatientDashboard() {
  const [beds, setBeds] = useState<Record<string, PatientData>>(INITIAL_BEDS);
  const [isConnected, setIsConnected] = useState(false);
  const [clock, setClock] = useState("");

  useEffect(() => {
    const timer = setInterval(() => {
      setClock(new Date().toLocaleTimeString("vi-VN", { hour12: false }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket: Socket = io(BACKEND_URL, {
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => setIsConnected(true));
    socket.on("disconnect", () => setIsConnected(false));

    // Bắt mọi sự kiện từ server.js (hỗ trợ cả JSON phẳng lẫn chuẩn FHIR R4)
    socket.onAny((_eventName: string, rawPayload: unknown) => {
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed =
          typeof rawPayload === "string"
            ? (JSON.parse(rawPayload) as Record<string, unknown>)
            : (rawPayload as Record<string, unknown>);
      } catch {
        return;
      }

      if (!parsed || typeof parsed !== "object") return;

      // Hỗ trợ trường hợp gói tin bọc trong trường "data" hoặc "observation"
      const payload =
        parsed.data &&
        typeof parsed.data === "object" &&
        !Array.isArray(parsed.data)
          ? (parsed.data as Record<string, unknown>)
          : parsed;

      // Trích xuất Patient ID từ cả dạng phẳng lẫn FHIR subject.reference
      let pid = String(
        payload.patient_id ?? payload.patientId ?? payload.id ?? "",
      );
      if (!pid && payload.subject && typeof payload.subject === "object") {
        const ref = String(
          (payload.subject as Record<string, unknown>).reference ?? "",
        );
        pid = ref.replace("Patient/", "");
      }

      let hrVal = payload.hr ?? payload.heart_rate;
      let spo2Val = payload.spo2 ?? payload.spo2_percent;
      let respVal = payload.resp ?? payload.resp_rpm;
      let newEcg = parseSignalArray(
        payload.ecg_signal ?? payload.ecg ?? payload.waveform_ecg,
      );
      let newPpg = parseSignalArray(
        payload.ppg_signal ?? payload.ppg ?? payload.waveform_ppg,
      );

      // Nếu Backend gửi nguyên gói FHIR Observation có mảng component[]
      if (Array.isArray(payload.component)) {
        for (const comp of payload.component as Array<
          Record<string, unknown>
        >) {
          const codeObj = comp.code as Record<string, unknown> | undefined;
          const codingArr = Array.isArray(codeObj?.coding)
            ? (codeObj?.coding as Array<Record<string, unknown>>)
            : [];
          const codeText = String(
            codeObj?.text ?? codingArr[0]?.code ?? "",
          ).toLowerCase();

          const valQty = comp.valueQuantity as
            | Record<string, unknown>
            | undefined;
          const valSampled = comp.valueSampledData as
            | Record<string, unknown>
            | undefined;

          if (
            codeText.includes("heart") ||
            codeText.includes("8867-4") ||
            codeText === "hr"
          ) {
            hrVal = valQty?.value ?? hrVal;
          } else if (
            codeText.includes("oxygen") ||
            codeText.includes("2708-6") ||
            codeText.includes("spo2")
          ) {
            spo2Val = valQty?.value ?? spo2Val;
          } else if (
            codeText.includes("respiratory") ||
            codeText.includes("9279-1") ||
            codeText.includes("resp")
          ) {
            respVal = valQty?.value ?? respVal;
          } else if (codeText.includes("ecg") || codeText.includes("131328")) {
            if (newEcg.length === 0)
              newEcg = parseSignalArray(valSampled?.data);
          } else if (codeText.includes("ppg") || codeText.includes("pleth")) {
            if (newPpg.length === 0)
              newPpg = parseSignalArray(valSampled?.data);
          }
        }
      }

      // Bỏ qua nếu gói tin không chứa bất kỳ chỉ số sinh tồn hay sóng nào
      if (
        !pid &&
        hrVal === undefined &&
        spo2Val === undefined &&
        newEcg.length === 0 &&
        newPpg.length === 0
      ) {
        return;
      }

      let targetKey = "BED_01";
      if (pid.includes("02")) targetKey = "BED_02";
      else if (pid.includes("03")) targetKey = "BED_03";
      else if (pid.includes("04")) targetKey = "BED_04";

      setBeds((prev) => {
        const current = prev[targetKey];
        const mergedEcg =
          newEcg.length > 0
            ? [...current.ecg_buffer, ...newEcg].slice(-MAX_POINTS)
            : current.ecg_buffer;
        const mergedPpg =
          newPpg.length > 0
            ? [...current.ppg_buffer, ...newPpg].slice(-MAX_POINTS)
            : current.ppg_buffer;

        const parsedHr =
          hrVal !== undefined && hrVal !== null ? Number(hrVal) : current.hr;
        const parsedSpo2 =
          spo2Val !== undefined && spo2Val !== null
            ? Number(spo2Val)
            : current.spo2;
        const parsedResp =
          respVal !== undefined && respVal !== null
            ? Number(respVal)
            : current.resp;

        return {
          ...prev,
          [targetKey]: {
            ...current,
            patient_id: pid || current.patient_id,
            hr: Number.isNaN(parsedHr as number) ? current.hr : parsedHr,
            spo2: Number.isNaN(parsedSpo2 as number)
              ? current.spo2
              : parsedSpo2,
            resp: Number.isNaN(parsedResp as number)
              ? current.resp
              : parsedResp,
            priority: String(payload.priority ?? current.priority),
            ai_result: String(
              payload.ai_result ?? payload.alert ?? current.ai_result,
            ),
            ecg_buffer: mergedEcg,
            ppg_buffer: mergedPpg,
            last_update: Date.now(),
          },
        };
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return (
    <main className="min-h-screen w-full bg-[#070d19] text-slate-100 px-5 py-4 flex flex-col gap-4">
      {/* HEADER TRUNG TÂM */}
      <header className="w-full flex flex-wrap items-center justify-between bg-[#0d1627] border border-slate-800/80 rounded-2xl px-6 py-3.5 shadow-lg">
        <div className="flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg md:text-xl font-bold tracking-wide text-white uppercase">
              TRẠM GIÁM SÁT BỆNH NHÂN TRUNG TÂM
            </h1>
            <p className="text-xs text-slate-400">
              Đại học Bách Khoa Hà Nội — IoT & Edge AI Patient Gateway (FHIR R4
              Standard)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border ${
              isConnected
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                : "bg-rose-500/10 border-rose-500/40 text-rose-400"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isConnected ? "bg-emerald-400 animate-pulse" : "bg-rose-500"
              }`}
            />
            {isConnected ? "SOCKET ONLINE" : "DISCONNECTED"}
          </div>
          <div className="px-4 py-1.5 rounded-xl bg-slate-900 border border-slate-800 font-mono text-sm font-semibold text-slate-200">
            {clock || "00:00:00"}
          </div>
        </div>
      </header>

      {/* LƯỚI 4 MÁY MONITOR KÉO DÀI FULL-WIDTH */}
      <section className="w-full grid grid-cols-1 xl:grid-cols-2 gap-4 flex-1">
        {Object.entries(beds).map(([key, bed]) => {
          const isCritical = bed.priority === "HIGH";
          return (
            <div
              key={key}
              className={`w-full rounded-2xl p-4 flex flex-col gap-3 transition-all duration-300 border ${
                isCritical
                  ? "bg-[#190d14] border-rose-500/70 shadow-[0_0_25px_rgba(244,63,94,0.18)]"
                  : "bg-[#0d1525] border-slate-800/90 shadow-md"
              }`}
            >
              {/* HÀNG 1: THÔNG TIN GIƯỜNG + 3 CHỈ SỐ SINH TỒN NẰM NGANG */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`px-3 py-1 rounded-lg text-xs font-bold tracking-wider ${
                      isCritical
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                    }`}
                  >
                    {bed.bed_label}
                  </span>
                  <span className="font-mono text-sm font-semibold text-slate-200">
                    {bed.patient_id}
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-mono bg-slate-900 text-amber-300 border border-slate-700/80">
                    {bed.source_type.includes("RS232") ? (
                      <Cpu className="w-3 h-3" />
                    ) : (
                      <Wifi className="w-3 h-3" />
                    )}
                    {bed.source_type}
                  </span>
                </div>

                {/* 3 Ô CHỈ SỐ HR / SpO2 / RESP */}
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2 bg-[#080e1a] border border-slate-800 px-3 py-1 rounded-xl">
                    <Heart
                      className={`w-4 h-4 ${
                        isCritical
                          ? "text-rose-500 animate-ping"
                          : "text-emerald-400"
                      }`}
                    />
                    <span className="text-[11px] text-slate-400 font-semibold">
                      HR
                    </span>
                    <span
                      className={`font-mono text-xl font-bold ${
                        isCritical ? "text-rose-400" : "text-emerald-400"
                      }`}
                    >
                      {bed.hr ?? "--"}
                    </span>
                    <span className="text-[10px] text-slate-500">bpm</span>
                  </div>

                  <div className="flex items-center gap-2 bg-[#080e1a] border border-slate-800 px-3 py-1 rounded-xl">
                    <Droplets className="w-4 h-4 text-cyan-400" />
                    <span className="text-[11px] text-slate-400 font-semibold">
                      SpO2
                    </span>
                    <span className="font-mono text-xl font-bold text-cyan-400">
                      {bed.spo2 ?? "--"}
                    </span>
                    <span className="text-[10px] text-slate-500">%</span>
                  </div>

                  <div className="flex items-center gap-2 bg-[#080e1a] border border-slate-800 px-3 py-1 rounded-xl">
                    <Wind className="w-4 h-4 text-amber-400" />
                    <span className="text-[11px] text-slate-400 font-semibold">
                      RESP
                    </span>
                    <span className="font-mono text-xl font-bold text-amber-400">
                      {bed.resp ?? "--"}
                    </span>
                    <span className="text-[10px] text-slate-500">/p</span>
                  </div>
                </div>
              </div>

              {/* HÀNG 2: KHUNG SÓNG CANVAS KÉO DÀI 100% CHIỀU RỘNG CARD */}
              <WaveformCanvas
                ecgData={bed.ecg_buffer}
                ppgData={bed.ppg_buffer}
                isCritical={isCritical}
              />

              {/* HÀNG 3: TRẠNG THÁI CHẨN ĐOÁN EDGE AI */}
              <div className="flex items-center justify-between text-xs pt-0.5">
                <div className="flex items-center gap-1.5 text-slate-400">
                  {isCritical ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Cpu className="w-4 h-4 text-indigo-400" />
                  )}
                  <span>TinyML AI Edge Level 2:</span>
                </div>
                <span
                  className={`px-3 py-0.5 rounded-md font-mono font-semibold ${
                    isCritical
                      ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                      : "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                  }`}
                >
                  {bed.ai_result}
                </span>
              </div>
            </div>
          );
        })}
      </section>
    </main>
  );
}
