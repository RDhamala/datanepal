"use client";

import { useEffect, useState } from "react";
import { answers, sendPilot, setSharing, sharing } from "@/lib/pilot";

export function Pilot() {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    function reveal() {
      if (location.hash === "#pilot") setOpen(true);
    }
    setEnabled(sharing());
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  useEffect(() => {
    if (!open) return;
    document.getElementById("pilot-panel")?.scrollIntoView({ block: "nearest" });
  }, [open, status, notice]);

  async function submit() {
    setStatus("sending");
    setStatus((await sendPilot("feedback." + answer)) ? "sent" : "error");
  }

  return (
    <div className="pilot">
      <button
        id="pilot"
        type="button"
        aria-expanded={open}
        aria-controls="pilot-panel"
        onClick={() => setOpen(!open)}
      >
        Feedback
      </button>
      <div id="pilot-panel" hidden={!open}>
        {status !== "sent" && (
          <>
            <label htmlFor="pilot-answer">Did you find what you needed?</label>
            <div className="pilot-row">
              <select
                id="pilot-answer"
                value={answer}
                disabled={status === "sending"}
                onChange={(e) => setAnswer(e.target.value)}
              >
                <option value="">Choose an answer</option>
                {Object.entries(answers).map(([code, text]) => (
                  <option key={code} value={code}>
                    {text}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!answer || status === "sending"}
                onClick={submit}
              >
                {status === "sending" ? "Sending…" : "Send feedback"}
              </button>
            </div>
          </>
        )}
        <div role="status">
          {status === "sent" && "Thank you for your feedback."}
          {status === "error" && "Couldn’t confirm delivery. Please try again."}
        </div>
        <p>Only your answer and page type are sent.</p>
        <label className="pilot-opt">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              const wanted = e.target.checked;
              const saved = setSharing(wanted);
              setEnabled(saved);
              const warning = "Sharing unavailable in this browser.";
              setNotice(saved === wanted ? "" : warning);
            }}
          />
          Also count searches and profile actions in this tab
        </label>
        <div role="status">{notice}</div>
      </div>
    </div>
  );
}
