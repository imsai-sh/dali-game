"""Bake shaded crown impostors in four habits, using a fixed seed."""

import cv2, numpy as np, random, math

r = random.Random(604)
u = r.uniform
N = 512
sheet = np.zeros((N, N * 4, 4), np.uint8)
for k in range(4):
    im = np.zeros((N, N, 4), np.uint8)

    def xy(x, y):
        return round((x + 1) * N * 0.5), round((1 - y) * N * 0.5)

    cv2.line(im, xy(0.012, -0.99), xy(-0.02, 0.06), (51, 41, 32, 255), 11)
    clumps = []
    for j in range(19):
        a = j * 2.39996
        y = u(-0.4, 0.58)
        radius = math.sqrt(max(0.04, 1 - (y - 0.05) ** 2 * 2.6)) * u(0.27, 0.73)
        x = math.sin(a) * radius
        d = math.cos(a) * radius
        if k == 3:
            x *= 0.65 - y * 0.55
        if k == 1:
            y = 0.09 + (y - 0.05) * 0.73
        for s in [-1, 1]:
            cv2.line(
                im,
                xy(0, min(-0.12, y - 0.26)),
                xy(x + 0.05 * s, y),
                (55, 49, 41, 255),
                4,
            )
        for i in range(14):
            X = x + u(-0.18, 0.18)
            Y = y + u(-0.13, 0.17)
            clumps.append((d + u(-0.2, 0.2), X, Y, u(0.081, 0.207)))
    for d, x, y, l in sorted(clumps):
        if abs(x) + l > 0.976 or abs(y) + l > 0.985:
            continue
        sun = 1.5 + y * 1.18 - x * 0.65 + u(-0.28, 0.32) + 0.28 * d
        for _ in range(530):
            f = u(0, 6.283)
            t = r.random() ** 0.49
            dx = t * math.cos(f)
            dy = t * math.sin(f)
            z = math.sqrt(1 - t * t)
            m = max(
                0.29, sun * (0.68 + 0.37 * z + 0.35 * dy - 0.29 * dx) + u(-0.32, 0.36)
            )
            c = [min(255, round(a * m)) for a in [50, 62, 27]]
            cv2.ellipse(
                im,
                xy(x + dx * l, y + dy * l),
                (r.randint(1, 5), r.randint(1, 4)),
                u(0, 180),
                0,
                360,
                (*c, 255),
                -1,
            )
    im[:, :, :3] = np.where(
        (im[:, :, 3:] > 0),
        im[:, :, :3],
        cv2.dilate(im[:, :, :3], np.ones((7, 7), "uint8")),
    )
    sheet[:, N * k : N * (k + 1)] = im
cv2.imwrite(
    "public/world/canopy.png",
    cv2.resize(sheet, (1024, 256), interpolation=cv2.INTER_AREA)[:, :, [2, 1, 0, 3]],
)
