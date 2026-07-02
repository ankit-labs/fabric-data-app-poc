//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "@/App";

vi.mock("@/components/dashboard/DashboardPage", () => ({
    DashboardPage: () => <div data-testid="dashboard-page">Dashboard</div>,
}));

describe("App", () => {
    it("renders without throwing", () => {
        expect(() => render(<App />)).not.toThrow();
    });

    it("mounts the dashboard page", () => {
        render(<App />);
        expect(screen.getByTestId("dashboard-page")).toBeInTheDocument();
    });
});
