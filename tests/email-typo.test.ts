import { describe, expect, it } from "vitest";
import { emailTypo } from "@/lib/account/emailTypo";

describe("emailTypo", () => {
  it("suggests the provider for common slips", () => {
    expect(emailTypo("sam@gmial.com")).toBe("sam@gmail.com");
    expect(emailTypo("sam@gmail.con")).toBe("sam@gmail.com");
    expect(emailTypo("Sam@yaho.com")).toBe("Sam@yahoo.com");
    expect(emailTypo("sam@hotmial.com")).toBe("sam@hotmail.com");
  });
  it("leaves real and unknown domains alone", () => {
    expect(emailTypo("sam@gmail.com")).toBeNull();
    expect(emailTypo("sam@stormsync.org")).toBeNull();
    expect(emailTypo("sam")).toBeNull();
  });
});
