import {describe,it,expect} from "vitest";
import {render,screen} from "@testing-library/react";
import {createRootRoute,createRoute,createRouter,createMemoryHistory,Outlet,RouterProvider} from "@tanstack/react-router";
import {PatientsLayout} from "@/routes/_authenticated/pacientes";

describe("patient nested route mounted in browser router",()=>{
 it("renders the chart child rather than silently rendering the patient list again",async()=>{
  const root=createRootRoute({component:()=> <Outlet/>});
  const parent=createRoute({getParentRoute:()=>root,path:"/pacientes",component:PatientsLayout});
  const child=createRoute({getParentRoute:()=>parent,path:"$patientId",
   component:()=> <div data-testid="chart-visible">Prontuário clínico individual</div>});
  const router=createRouter({routeTree:root.addChildren([parent.addChildren([child])]),
   history:createMemoryHistory({initialEntries:["/pacientes/12345678-1234-4123-8123-123456789012"]})});
  render(<RouterProvider router={router}/>);
  expect((await screen.findByTestId("chart-visible")).textContent).toContain("Prontuário clínico individual");
 });
});
