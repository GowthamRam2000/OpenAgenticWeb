#include <array>
#include <cctype>
#include <charconv>
#include <cmath>
#include <iostream>
#include <numbers>
#include <set>
#include <stdexcept>
#include <string>

using std::string;
constexpr double pi = std::numbers::pi;

string number(double value) {
    char buf[32];
    auto end = std::to_chars(buf, buf + sizeof buf, value, std::chars_format::fixed, 2).ptr;
    while (end[-1] == '0')
        --end;
    if (end[-1] == '.')
        --end;
    string result(buf, end);
    return result == "-0" ? "0" : result;
}

string point(double x, double y) { return number(x) + " " + number(y); }
string polar(double x, double y, double radius, double angle) {
    return point(x + radius * std::cos(angle), y + radius * std::sin(angle));
}

string ticks(int x, int y, int r, int count) {
    string d;
    for (int i = 0; i < count; ++i) {
        double a = 2 * pi * i / count;
        d += "M" + polar(x, y, r, a) + "L" + polar(x, y, r - (i % 4 ? 2 : 5), a);
    }
    return d;
}

string seal(const string &hash) {
    if (hash.size() != 64 || hash.find_first_not_of("0123456789abcdefABCDEF") != string::npos)
        throw std::invalid_argument("Expected exactly 64 hexadecimal digits");
    std::array<unsigned, 32> bytes{};
    string d = "M1 12a11 11 0 1 0 22 0a11 11 0 1 0-22 0";
    unsigned phase = 0;
    for (int i = 0; i < 32; ++i) {
        auto start = hash.data() + 2 * i;
        std::from_chars(start, start + 2, bytes[i], 16);
        phase ^= bytes[i];
        // Each byte owns one tick. Independent nibble offsets survive rounding.
        double a = pi * i / 16;
        double r = 7.1 + .13 * (bytes[i] >> 4) + .25 * std::cos(4 * a);
        d +=
            "M" + polar(12, 12, 10, a) + "L" + polar(12, 12, r, a + .009 * ((bytes[i] & 15) - 7.5));
    }
    const double golden = pi * (3 - std::sqrt(5.));
    for (int i = 0; i < 3; ++i) {
        double a = phase * pi / 128 + i * golden;
        double b = a + golden;
        d += "M" + polar(12, 12, 6, a) + "Q" + polar(12, 12, 4 + bytes[i] / 64., (a + b) / 2) +
             " " + polar(12, 12, 6, b);
    }
    return d + "M10 12h4M12 10v4";
}

string mark() {
    auto tip = polar(12, 12, 10, -pi / 4);
    return "M" + polar(12, 12, 10, -pi / 2) + "A10 10 0 1 0 22 12M12 12L" + tip;
}

string cover() {
    string rails, source, evidence;
    for (int i = -1; i <= 1; ++i) {
        int y = 68 + i * 17, z = 68 + i * 7;
        rails += "M" + point(204, y) + "C" + point(344, y) + " " + point(383, z) + " " +
                 point(507, z) + "M" + point(613, z) + "C" + point(737, z) + " " + point(776, y) +
                 " " + point(920, y);
        source += "<path d=\"M" + point(96, 136 - y) + "l54-26 54 26-54 26Z\"/>";
        evidence += "<path d=\"M" + point(930 + i * 10, 32 - i * 10) + "h80v72h-80Z\"/>";
    }
    return R"svg(<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 180" role="img" aria-label="Source, verification, evidence" fill="none" stroke="currentColor" stroke-width="1.75">
<path stroke="var(--line,currentColor)" stroke-dasharray="3 5" d="M0 15h1120M0 121h1120M150 0v136M560 0v136M970 0v136"/>
<path d=")svg" +
           rails + R"svg("/>
<g fill="var(--paper,none)">)svg" +
           source + evidence + R"svg(</g>
<path d="M124 51l25-12m-13 18 26-12m-13 18 26-12M952 38h39m-39 12h55m-55 12h25m-25 12h31"/>
<circle cx="1001" cy="74" r="10"/><path d="m996 74 4 4 6-8"/>
<circle cx="560" cy="68" r="53"/><circle cx="560" cy="68" r="35"/>
<path d=")svg" +
           ticks(560, 68, 48, 48) + R"svg("/>
<path d="M500 68h20m80 0h20M560 8v20m0 80v20m-18-62 13 14 23-26" stroke-width="3"/>
<g fill="var(--ink,currentColor)" stroke="none" text-anchor="middle" font-size="18" font-weight="580"><text x="150" y="164">Source</text><text x="560" y="164">Verification</text><text x="970" y="164">Evidence</text></g>
</svg>)svg";
}

string plane(double x, double y, double w, double h) {
    return "M" + point(x, y) + "h" + number(w) + "v" + number(h) + "H" + number(x) + "Z";
}

string ring(double x, double y, double r) {
    auto arc = "a" + point(r, r) + " 0 1 0 ";
    return "M" + point(x - r, y) + arc + point(2 * r, 0) + arc + point(-2 * r, 0) + "Z";
}

void icons() {
    std::cout << "export const icons = {\n";
    auto emit = [](const string &name, const string &facet, const string &edges) {
        std::cout << "  " << name << ": { facet: '" << facet << "', edges: '" << edges << "' },\n";
    };
    auto tower = plane(3, 3, 8, 18);
    emit("Overview", tower, tower + plane(14, 3, 7, 7) + "M14 14h7M14 18h4M6 7h2");
    string nodes = ring(12, 12, 3), orbit;
    for (int i = 0; i < 3; ++i) {
        double a = 2 * pi * i / 3 - pi / 4;
        nodes += ring(12 + 9 * std::cos(a), 12 + 9 * std::sin(a), 2);
        orbit += "M" + polar(12, 12, 9, a + .23) + "A9 9 0 0 1 " +
                 polar(12, 12, 9, a + 2 * pi / 3 - .23) + "M" + polar(12, 12, 3, a) + "L" +
                 polar(12, 12, 7, a);
    }
    emit("Federation", nodes, orbit + nodes);
    auto bridge = plane(8, 10, 8, 4);
    emit("Drift", bridge + "M3 3H9L6 8V16L9 21H3Z",
         bridge + "M3 3h6L6 8v8l3 5H3M21 3h-6l3 5v8l-3 5h6M6 12h2m8 0h2");
    auto lock = plane(9, 11, 6, 5);
    emit("Security", "M12 2L3 6V14L6 18L12 22Z" + lock,
         "M12 2L3 6V14L6 18L12 22L18 18L21 14V6ZM10 11V9a2 2 0 0 1 4 0v2" + lock);
    auto ports = plane(2, 5, 5, 6) + plane(17, 13, 5, 6);
    emit("Protocols", ports + "M7 8H13V16H10V11H7Z",
         ports + "M7 5h9v5h5M7 8h6v8h4M3 14h5v5h9M11 12v4");
    string roof;
    for (int i = 0; i < 4; ++i)
        roof +=
            (i ? "L" : "M") + point(12 + 9 * std::cos(i * pi / 2), 7 + 5 * std::sin(i * pi / 2));
    emit("Release", roof + "Z", roof + "ZM3 7v10l9 5 9-5V7M12 12v10M7.5 4.5l9 5");
    string bars, strata, columns, board, tabs;
    for (int i = 0; i < 3; ++i) {
        bars += plane(3 + 7 * i, 14 - 5 * i, 4, 6 + 5 * i);
        strata += plane(2, 3 + 7 * i, 20, 4);
        columns += plane(2, 3 + 7 * i, 6, 4);
        board += plane(2 + 7 * i, 4, 6, 16);
        tabs += plane(2 + 7 * i, 4, 6, 5 + 3 * i);
    }
    emit("Outcomes", bars, bars);
    auto steps = plane(3, 3, 6, 6) + plane(15, 15, 6, 6);
    emit("Workflows", steps, steps + ring(6, 18, 3) + "M6 9v6M9 6h6l3 3v6M9 18h6");
    auto dial = ring(12, 12, 9);
    emit("Readiness", "M12 12V3A9 9 0 0 1 21 12Z",
         dial + "M12 3v3M3 12h3M18 12h3M12 12l4-4M9 17h6");
    auto plate = plane(3, 6, 15, 15);
    emit("Verification", plate, plate + "M7 3h14v14M7 13l3 3 5-6");
    auto joints = ring(6, 5, 2.7) + ring(18, 5, 2.7) + ring(6, 19, 2.7);
    emit("Changes", joints, joints + "M6 8v8M18 8v1l-3 3H9l-3 3");
    emit("Datasette", columns, strata + "M8 3v4M8 10v4M8 17v4");
    emit("Kanboard", tabs, board + "M2 9h6M9 12h6M16 15h6");
    string receipt = "M4 2H20V22";
    for (int i = 0; i < 4; ++i)
        receipt += "l" + point(-4, i % 2 ? 2 : -2);
    emit("RetailCheck", plane(4, 2, 16, 6), receipt + "ZM4 8h16M8 12h4m3 0h1M8 16h8");
    std::cout << "}\n";
}

void artwork() {
    std::cout << "export const brand = '" << mark() << "'\n"
              << "export const onboardBlueprint = 'M34 14h32v28H34ZM34 21h32M41 26v11m0-6h10v-5"
              << "M166 27a14 14 0 1 0 28 0a14 14 0 1 0-28 0" << ticks(180, 27, 12, 12)
              << "M190 37l7 7M295 15h30v25h-30ZM299 44h22'\n";
}

string quoted(const string &text) {
    string out = "\"";
    for (char c : text) {
        if (c == '"' || c == '\\')
            out += '\\';
        if (static_cast<unsigned char>(c) >= 0x20)
            out += c;
    }
    return out + "\"";
}

// Seating chart: the application sits at the centre of a half ring. Each ring is
// one level of trust (agent reads, agent drafts, people only) and each wedge is
// one application, so distance from the centre shows how far an agent may go.
void stage() {
    struct Seat {
        string app, effect, label;
    };
    std::vector<Seat> seats;
    std::vector<string> apps;
    for (string line; std::getline(std::cin, line);) {
        auto a = line.find('\t'), b = line.find('\t', a + 1);
        if (a == string::npos || b == string::npos)
            continue;
        Seat s{line.substr(0, a), line.substr(a + 1, b - a - 1), line.substr(b + 1)};
        if (s.effect != "read" && s.effect != "draft" && s.effect != "manual")
            throw std::invalid_argument("Unknown effect " + s.effect);
        if (std::find(apps.begin(), apps.end(), s.app) == apps.end())
            apps.push_back(s.app);
        seats.push_back(s);
    }
    if (seats.empty())
        throw std::invalid_argument("Expected app<TAB>effect<TAB>label lines");
    const std::array<string, 3> rows{"read", "draft", "manual"};
    const std::array<double, 3> radius{128, 190, 250};
    constexpr double cx = 320, cy = 300, gap = .07;
    const double span = pi - gap * static_cast<double>(apps.size() - 1);
    std::cout << "export const stage = {\n  viewBox: '-4 -14 648 334',\n  centre: [" << cx << ", "
              << cy << "],\n  rings: [\n";
    for (int r = 0; r < 3; ++r)
        std::cout << "    { effect: '" << rows[r] << "', radius: " << radius[r] << ", d: 'M"
                  << point(cx - radius[r], cy) << "A" << point(radius[r], radius[r]) << " 0 0 1 "
                  << point(cx + radius[r], cy) << "' },\n";
    std::cout << "  ],\n  apps: [\n";
    // Each wedge gets the angle its most crowded ring needs, so seats keep an
    // even pitch on every ring instead of crowding the small inner one.
    auto rowSize = [&](const string &app, int r) {
        return static_cast<double>(std::count_if(seats.begin(), seats.end(), [&](const Seat &s) {
            return s.app == app && s.effect == rows[static_cast<std::size_t>(r)];
        }));
    };
    std::vector<double> need;
    double needed = 0;
    for (const auto &app : apps) {
        double n = 0;
        for (int r = 0; r < 3; ++r)
            n = std::max(n, (rowSize(app, r) + .5) / radius[static_cast<std::size_t>(r)]);
        need.push_back(n);
        needed += n;
    }
    double start = pi;
    string seatOut;
    for (std::size_t a = 0; a < apps.size(); ++a) {
        const string &app = apps[a];
        double sweep = span * need[a] / needed;
        double mid = start + sweep / 2;
        // Wedge outline from the inner apron to just past the outer ring.
        string wedge = "M" + polar(cx, cy, 96, start) + "L" + polar(cx, cy, 274, start) + "A274 274 0 0 1 " +
                       polar(cx, cy, 274, start + sweep) + "L" + polar(cx, cy, 96, start + sweep) +
                       "A96 96 0 0 0 " + polar(cx, cy, 96, start) + "Z";
        // Side labels hug the drawing's outer edge and sit a line higher, so the
        // text runs away from the seats instead of across them.
        const bool side = std::abs(std::cos(mid)) > .5;
        const double lx = side ? (std::cos(mid) > 0 ? 640 : 0) : cx + 292 * std::cos(mid);
        const double ly = cy + 292 * std::sin(mid) - (side ? 8 : 0);
        std::cout << "    { title: " << quoted(app) << ", d: '" << wedge << "', label: [" << number(lx)
                  << ", " << number(ly) << "] },\n";
        for (int r = 0; r < 3; ++r) {
            std::vector<const Seat *> row;
            for (const auto &s : seats)
                if (s.app == app && s.effect == rows[r])
                    row.push_back(&s);
            // Keep dots clear of the wedge's edge lines.
            double pad = 9 / radius[static_cast<std::size_t>(r)];
            for (std::size_t i = 0; i < row.size(); ++i) {
                double t = start + pad +
                           (sweep - 2 * pad) * (static_cast<double>(i) + .5) / static_cast<double>(row.size());
                seatOut += "    { app: " + quoted(app) + ", effect: '" + rows[r] +
                           "', label: " + quoted(row[i]->label) + ", x: " +
                           number(cx + radius[r] * std::cos(t)) + ", y: " +
                           number(cy + radius[r] * std::sin(t)) + " },\n";
            }
        }
        start += sweep + gap;
    }
    std::cout << "  ],\n  seats: [\n" << seatOut << "  ],\n";
    // Three beats of a scene: the steady platform, the tilt, the resolution.
    std::cout << "  beats: {\n    platform: 'M3 15h18M6 15V9h12v6M12 9V5',\n"
              << "    tilt: 'M" << polar(12, 14, 9, pi + .38) << "L" << polar(12, 14, 9, .38)
              << "M12 14v6M9 20h6M" << polar(12, 14, 6, pi + .38) << "v-5',\n"
              << "    resolution: 'M3 15h18M12 15v5M9 20h6M8 9l3 3 5-6',\n  },\n}\n";
}

int main(int argc, char **argv) try {
    string mode = argc > 1 ? argv[1] : "";
    if (mode == "--seal" && argc == 3)
        std::cout
            << R"svg(<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=".85"><path d=")svg"
            << seal(argv[2]) << "\"/></svg>\n";
    else if (mode == "--batch") {
        std::set<string> hashes;
        for (string h; std::cin >> h;) {
            for (char &c : h)
                c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
            hashes.insert(h);
        }
        std::cout << "export const seals = {\n";
        for (const auto &h : hashes)
            std::cout << "  '" << h << "': '" << seal(h) << "',\n";
        std::cout << R"js(}
export function sealPath(hash) {
  if (!/^[a-f0-9]{64}$/i.test(hash)) throw Error('Invalid SHA-256')
  return seals[hash.toLowerCase()] ?? Array.from(hash, (digit, i) => {
    const a = i * Math.PI / 32
    const r = 6 + parseInt(digit, 16) / 4
    return 'M' + [12 + 11*Math.cos(a),12 + 11*Math.sin(a)] + 'L' + [12 + r*Math.cos(a),12 + r*Math.sin(a)]
  }).join('')
}
)js";
    } else if (mode == "--cover")
        std::cout << cover() << '\n';
    else if (mode == "--icons")
        icons();
    else if (mode == "--art")
        artwork();
    else if (mode == "--stage")
        stage();
    else if (mode == "--loader")
        std::cout << R"svg(<svg xmlns="http://www.w3.org/2000/svg" class="oaw-loader-mark" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M32 7a25 25 0 0 1 25 25M32 57A25 25 0 0 1 7 32M9 22A25 25 0 0 1 22 9M55 42a25 25 0 0 1-13 13"/><path stroke="var(--positive)" d="M16 32a16 16 0 0 1 24-14M48 32a16 16 0 0 1-24 14)svg"
                  << ticks(32, 32, 10, 12)
                  << R"svg("/><path stroke="var(--foreground)" d="M4 13V4h9M51 4h9v9M60 51v9h-9M13 60H4v-9M28 32h8M32 28v8"/></svg>)svg" << '\n';
    else if (mode == "--mark")
        std::cout
            << R"svg(<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><title>OpenAgenticWeb</title><style>svg{color-scheme:light dark;color:light-dark(oklch(44% .145 256),oklch(69% .145 254))}</style><path stroke="var(--action,currentColor)" stroke-width="2.5" stroke-linecap="round" d=")svg"
            << mark()
            << R"svg("/><circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="19.07" cy="4.93" r="3" fill="var(--positive,light-dark(oklch(48% .13 168),oklch(73% .125 168)))"/></svg>)svg";
    else if (mode == "--charter")
        std::cout
            << R"svg(<svg xmlns="http://www.w3.org/2000/svg" width="44" height="48" viewBox="0 0 44 48" stroke="currentColor" stroke-width="1.4" fill="none" aria-hidden="true"><path d="M26 41H6V4h20l10 10v7M26 4v10h10M12 18h17M12 23h11M12 28h7"/><g stroke="var(--action,currentColor)"><circle cx="32" cy="32" r="9"/><path d=")svg"
            << ticks(32, 32, 7, 12) << R"svg(M28 40l-1 6 5-2 5 2-1-6"/></g></svg>)svg";
    else
        throw std::invalid_argument("Use --seal HEX, --batch, --cover, --icons, --art, --loader, --charter or --mark");
} catch (const std::exception &e) {
    std::cerr << e.what() << '\n';
    return 1;
}
