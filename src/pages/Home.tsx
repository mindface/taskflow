import { useState } from "react";

import DashBord from "../components/DashBord";
import Guidelines from "../components/Guidelines";
import WindowPage from "../components/core/WindowPage";
import DbInspector from "../components/DbInspector";

function Home() {
  const [tabNumber, setTabNumber] = useState(0);
  
  const viewHome = () => {
    switch (tabNumber) {
      case 0:
        return <WindowPage />;
      case 1:
        return <Guidelines />;
      case 2:
        return <DbInspector />;
      case 3:
        return <DashBord />;
      default:
        return <WindowPage />;
    }
  };
  return (
    <div className="main-box">
      <menu className="tab flex gap-2 p-2">
        <button onClick={() => setTabNumber(0)}>Window</button>
        <button onClick={() => setTabNumber(1)}>Guidelines</button>
        <button onClick={() => setTabNumber(2)}>DB Inspector</button>
        <button onClick={() => setTabNumber(3)}>Dashboard</button>
      </menu>
      <main className="main">
        {viewHome()}
      </main>
    </div>
  );
}

export default Home;
