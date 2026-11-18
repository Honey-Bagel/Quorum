import { describe, expect, it } from "vitest";
import { inviteCounts, inviteDates, inviteDescription } from "../invite-preview";

describe("invite preview text", () => {
    it("counts members and bookings", () => {
        expect(inviteCounts(6, 2)).toBe("6 in · 2 booked");
        expect(inviteCounts(1, 0)).toBe("1 in");
    });
    it("formats dates without a zone shift", () => {
        expect(inviteDates("2026-11-12", "2026-11-15")).toBe("Thu 12 Nov – Sun 15 Nov");
        expect(inviteDates("2026-11-12", "2026-11-12")).toBe("Thu 12 Nov");
        expect(inviteDates(null, null)).toBeNull();
    });
    it("builds one description line", () => {
        expect(
            inviteDescription({
                destination: "Portland",
                startDate: "2026-11-12",
                endDate: "2026-11-15",
                memberCount: 6,
                bookedCount: 2,
            }),
        ).toBe("Portland · Thu 12 Nov – Sun 15 Nov · 6 in · 2 booked");
    });
    it("skips missing dates", () => {
        expect(
            inviteDescription({ destination: "Lisbon", startDate: null, endDate: null, memberCount: 3, bookedCount: 0 }),
        ).toBe("Lisbon · 3 in");
    });
});
