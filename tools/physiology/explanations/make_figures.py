# -*- coding: utf-8 -*-
"""Схемы и графики для «объясняющих ответов» по физиологии.

Генерирует PNG в tools/physiology/explanations/figures/.
Подписи русские (DejaVu Sans входит в matplotlib и содержит кириллицу).
"""
import os
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figures")
os.makedirs(OUT, exist_ok=True)
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "figure.dpi": 150})


def save(fig, name):
    fig.savefig(os.path.join(OUT, name), bbox_inches="tight", facecolor="white")
    plt.close(fig)
    print("saved", name)


# 1. Потенциал действия с фазами, КУД и порогом
def fig_pd():
    t = np.linspace(0, 10, 1200)
    v = np.full_like(t, -70.0)
    rise = (t > 3) & (t < 4.2)
    fall = (t >= 4.2) & (t < 7.5)
    v[rise] = -70 + (95) * np.clip((t[rise] - 3) / 1.2, 0, 1) ** 0.8
    v[fall] = 25 - (95) * np.clip((t[fall] - 4.2) / 3.3, 0, 1) ** 1.1
    hyper = t >= 7.5
    v[hyper] = -70 - 10 * np.exp(-((t[hyper] - 7.5) / 0.9) ** 2) * np.exp(-(t[hyper] - 7.5) / 1.6)
    fig, ax = plt.subplots(figsize=(6.2, 3.6))
    ax.plot(t, v, lw=2, color="#1f4e79")
    ax.axhline(-70, color="gray", ls="--", lw=1)
    ax.axhline(-60, color="#c00000", ls=":", lw=1.2)
    ax.axhline(0, color="gray", lw=0.8)
    ax.annotate("Критический уровень\nдеполяризации (−60 мВ)", (0.2, -58), color="#c00000", fontsize=8)
    ax.annotate("Потенциал покоя (−70 мВ)", (0.2, -73), fontsize=8, color="gray")
    ax.annotate("порог", (2.7, -63), fontsize=8)
    ax.annotate("овершут (+25…+30 мВ)", (4.3, 27), fontsize=8)
    ax.annotate("следовая гиперполяризация", (8.2, -80), fontsize=8)
    ax.text(3.45, -35, "деполяризация", rotation=90, fontsize=8)
    ax.text(5.6, -35, "реполяризация", rotation=90, fontsize=8)
    ax.set_xlabel("время, мс"); ax.set_ylabel("мембранный потенциал, мВ")
    ax.set_title("Потенциал действия: фазы и порог", fontsize=10)
    ax.set_ylim(-92, 40)
    save(fig, "fig_pd.png")


# 2. Кривая сила–длительность
def fig_sd():
    t = np.linspace(0.05, 10, 600)
    I = 1 + 0.25 / t
    fig, ax = plt.subplots(figsize=(5.4, 3.6))
    ax.plot(t, I, lw=2, color="#1f4e79")
    ax.axhline(1.0, color="#c00000", ls="--", lw=1.2)
    ax.axvline(0.5, color="gray", ls=":", lw=1)
    ax.axhline(2.0, color="gray", ls=":", lw=1)
    ax.annotate("реобаза (минимальная сила при бесконечной длительности)", (2.0, 1.06), color="#c00000", fontsize=8)
    ax.annotate("полезное время", (0.53, 1.15), fontsize=8, rotation=90)
    ax.annotate("хронаксия:\nдвойная реобаза", (0.62, 2.05), fontsize=8)
    ax.set_xlabel("длительность стимула"); ax.set_ylabel("пороговая сила (в реобазах)")
    ax.set_title("Кривая сила–длительность (Гоорвейга–Вейса–Лапика)", fontsize=10)
    ax.set_xlim(0, 10); ax.set_ylim(0, 3.2)
    save(fig, "fig_sd.png")


# 3. Оптимум и пессимум частоты (лабильность)
def fig_lability():
    f = np.linspace(0, 100, 400)
    resp = 1.0 / (1 + (f / 55) ** 2) ** 0.5 * (1 - 0.85 / (1 + ((f - 72) / 9) ** -2 * 0 + 0) )  # контур
    amp = np.where(f <= 55, 1.0 - 0.15 * (f / 55) ** 2, 1.0 - 0.15 - 0.8 * np.clip((f - 55) / 40, 0, 1) ** 1.5)
    amp = np.clip(amp, 0.12, 1.0)
    fig, ax = plt.subplots(figsize=(5.6, 3.4))
    ax.plot(f, amp, lw=2, color="#1f4e79")
    ax.axvline(50, color="#2e7d32", ls="--", lw=1.2)
    ax.axvline(75, color="#c00000", ls="--", lw=1.2)
    ax.annotate("оптимум", (50.5, 0.9), color="#2e7d32", fontsize=9)
    ax.annotate("пессимум", (75.5, 0.9), color="#c00000", fontsize=9)
    ax.set_xlabel("частота раздражения, Гц"); ax.set_ylabel("амплитуда ответа (отн. ед.)")
    ax.set_title("Оптимум и пессимум частоты раздражения", fontsize=10)
    ax.set_ylim(0, 1.15)
    save(fig, "fig_lability.png")


# 4. Аккомодация: медленно нарастающий ток не возбуждает
def fig_accommodation():
    t = np.linspace(0, 8, 800)
    fig, ax = plt.subplots(figsize=(6.0, 3.4))
    fast = 6 + 2 * np.exp(-((t - 2) / 0.12) ** 2)
    slow = 6 + 4.5 * t / 8
    ax.plot(t, fast, lw=2, color="#2e7d32")
    ax.plot(t, slow, lw=2, color="#c00000")
    ax.axhline(7.5, color="gray", ls="--", lw=1.2)
    ax.annotate("порог", (6.4, 7.62), fontsize=8, color="gray")
    ax.annotate("быстрое нарастание:\nПД возникает", (2.15, 6.6), color="#2e7d32", fontsize=8)
    ax.annotate("медленное нарастание:\nпорог растёт вслед за током —\nвозбуждения нет (аккомодация)", (3.2, 9.6), color="#c00000", fontsize=8)
    ax.set_xlabel("время, мс"); ax.set_ylabel("сила тока (отн. ед.)")
    ax.set_title("Аккомодация возбудимой ткани", fontsize=10)
    ax.set_ylim(5.5, 10.8)
    save(fig, "fig_accommodation.png")


# 5. Нервно-мышечный синапс (схема)
def fig_synapse():
    fig, ax = plt.subplots(figsize=(6.6, 3.6))
    ax.add_patch(plt.Rectangle((0.5, 2.2), 2.2, 1.6, fill=False, lw=1.6, edgecolor="#1f4e79"))
    ax.text(1.6, 3.05, "нервное окончание\n(пресинапс)", ha="center", fontsize=8, color="#1f4e79")
    ax.add_patch(plt.Circle((1.2, 2.5), 0.12, color="#2e7d32"))
    ax.add_patch(plt.Circle((1.7, 2.45), 0.12, color="#2e7d32"))
    ax.add_patch(plt.Circle((2.2, 2.55), 0.12, color="#2e7d32"))
    ax.text(1.05, 2.02, "везикулы с ACh", fontsize=7.5)
    ax.annotate("", xy=(2.9, 1.6), xytext=(1.9, 2.15), arrowprops=dict(arrowstyle="->", lw=1.2, color="#2e7d32"))
    ax.text(2.6, 1.95, "Ca²⁺-зависимое\nвысвобождение ACh", fontsize=7.5, color="#2e7d32")
    ax.add_patch(plt.Rectangle((2.7, 1.35), 1.0, 0.16, color="#9e9e9e"))
    ax.text(3.2, 1.16, "синаптическая щель (~20 нм)", ha="center", fontsize=7.5)
    ax.add_patch(plt.Rectangle((2.3, 0.2), 2.8, 0.8, fill=False, lw=1.6, edgecolor="#7b1fa2"))
    ax.text(3.7, 0.62, "концевая пластинка (постсинапс):\nN-холинорецепторы, КУД", ha="center", fontsize=8, color="#7b1fa2")
    ax.annotate("", xy=(3.4, 1.05), xytext=(3.4, 1.32), arrowprops=dict(arrowstyle="->", lw=1.2))
    ax.text(3.55, 1.05, "ВПСП (ПКП)", fontsize=7.5)
    ax.axis("off")
    ax.set_title("Нервно-мышечный синапс", fontsize=10)
    ax.set_xlim(0.2, 5.6); ax.set_ylim(-0.1, 4.1)
    save(fig, "fig_synapse.png")


# 6. Саркомер: покой и сокращение (H-зона)
def fig_sarcomere():
    fig, axes = plt.subplots(2, 1, figsize=(6.2, 3.2))
    for ax, state, shift in zip(axes, ["покой", "сокращение"], [0.0, 0.45]):
        ax.axvline(1 + shift, color="#333", lw=2.5)
        ax.axvline(9 - shift, color="#333", lw=2.5)
        ax.text(1 + shift + 0.15, 0.72, "Z", fontsize=8); ax.text(9 - shift - 0.4, 0.72, "Z", fontsize=8)
        ax.add_patch(plt.Rectangle((2.1 + shift, 0.35), 1.2, 0.28, color="#c62828"))
        ax.add_patch(plt.Rectangle((6.7 - shift, 0.35), 1.2, 0.28, color="#c62828"))
        ax.add_patch(plt.Rectangle((3.3 + shift, 0.42), 3.4 - 2 * shift, 0.14, color="#1565c0"))
        ax.text(5.0, 0.08, state, ha="center", fontsize=8)
        ax.text(5.0, 0.62, "H-зона ↓", ha="center", fontsize=7.5, color="#555")
        ax.set_ylim(0, 0.9); ax.set_xlim(0.5, 9.5); ax.axis("off")
    fig.suptitle("Саркомер: тонкие (актин) и толстые (миозин) нити; при сокращении Z-линии сближаются", fontsize=9)
    save(fig, "fig_sarcomere.png")


# 7. ПД и фазы возбудимости (совмещённо)
def fig_refractory():
    t = np.linspace(0, 10, 1200)
    v = np.full_like(t, -70.0)
    rise = (t > 3) & (t < 4.2)
    fall = (t >= 4.2) & (t < 7.5)
    v[rise] = -70 + 95 * np.clip((t[rise] - 3) / 1.2, 0, 1) ** 0.8
    v[fall] = 25 - 95 * np.clip((t[fall] - 4.2) / 3.3, 0, 1) ** 1.1
    hyper = t >= 7.5
    v[hyper] = -70 - 10 * np.exp(-((t[hyper] - 7.5) / 0.9) ** 2) * np.exp(-(t[hyper] - 7.5) / 1.6)
    fig, ax = plt.subplots(figsize=(6.4, 3.8))
    ax.plot(t, v, lw=2, color="#1f4e79")
    ax.axhline(-70, color="gray", ls="--", lw=1)
    spans = [(3.0, 4.3, "абсолютная рефрактерность", "#c00000"),
             (4.3, 7.5, "относительная рефрактерность", "#ef6c00"),
             (7.5, 8.9, "экзальтация (супернормальность)", "#2e7d32"),
             (8.9, 10, "субнормальность", "#6a1b9a")]
    for a, b, txt, col in spans:
        ax.axvspan(a, b, alpha=0.10, color=col)
        ax.text((a + b) / 2, 34, txt, ha="center", fontsize=7.2, color=col)
    ax.set_xlabel("время, мс"); ax.set_ylabel("мембранный потенциал, мВ")
    ax.set_title("Потенциал действия и фазы изменённой возбудимости", fontsize=10)
    ax.set_ylim(-92, 42)
    save(fig, "fig_refractory.png")


# 8. Полярный закон раздражения (Пфлюгер): катод — замыкание, анод — размыкание
def fig_pfluger():
    fig, ax = plt.subplots(figsize=(6.4, 2.6))
    ax.plot([1, 9], [1.5, 1.5], lw=2, color="#333")
    ax.add_patch(plt.Circle((3, 1.5), 0.13, color="#c00000"))
    ax.add_patch(plt.Circle((7, 1.5), 0.13, color="#1f4e79"))
    ax.text(3, 1.05, "катод (−)", ha="center", fontsize=9, color="#c00000")
    ax.text(7, 1.05, "анод (+)", ha="center", fontsize=9, color="#1f4e79")
    ax.text(3, 1.95, "замыкание:\nвозбуждение под катодом", ha="center", fontsize=8, color="#c00000")
    ax.text(7, 1.95, "размыкание:\nвозбуждение под анодом", ha="center", fontsize=8, color="#1f4e79")
    ax.annotate("возбуждение распространяется к мышце", xy=(9.0, 1.5), xytext=(8.2, 2.5),
                fontsize=8, arrowprops=dict(arrowstyle="->", lw=1))
    ax.text(9.4, 1.5, "мышца →", fontsize=8)
    ax.set_xlim(0, 10.6); ax.set_ylim(0.3, 3.0); ax.axis("off")
    ax.set_title("Полярный закон раздражения (закон Пфлюгера)", fontsize=10)
    save(fig, "fig_pfluger.png")


if __name__ == "__main__":
    fig_pd(); fig_sd(); fig_lability(); fig_accommodation()
    fig_synapse(); fig_sarcomere(); fig_refractory(); fig_pfluger()
    print("done ->", OUT)
