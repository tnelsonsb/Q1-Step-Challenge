import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { requireMember } from "@/lib/api";

export const metadata: Metadata = { title: "How scoring works" };

export default async function RulesPage() {
  const me = await requireMember();
  return (
    <Shell me={me}>
      <article className="prose">
        <h1>How scoring works</h1>
        <p>Each week runs Monday through Sunday. Reporting opens at the start of the next Monday and closes at the end of Tuesday, Hawaiʻi time. Organizers publish on Wednesday.</p>
        <h2>Credited steps</h2>
        <table className="breakdown">
          <tbody>
            <tr><th scope="row">Every tracked step</th><td>1</td></tr>
            <tr><th scope="row">Each swim minute</th><td>150</td></tr>
            <tr><th scope="row">Each bike minute</th><td>125</td></tr>
          </tbody>
        </table>
        <p>For example, 42,000 tracked steps, 30 swim minutes and 40 bike minutes make 51,500 credited steps.</p>
        <h2>What to count</h2>
        <ul>
          <li>Count all device-tracked steps, including steps at work. Use one primary device, or a health app that already combines your devices.</li>
          <li>Indoor and outdoor cycling, including Peloton, use the bike rate. Swimming and biking are the only activities that convert.</li>
          <li>Steps tracked during other workouts are already in your total.</li>
          <li>If your app turned a swim or ride into steps, remove those before reporting so each activity counts once.</li>
          <li>Keep your tracker summary or activity log. You may be asked to show it.</li>
        </ul>
        <h2>What you can earn each week</h2>
        <table className="breakdown">
          <tbody>
            <tr><th scope="row">35,000</th><td>One finale entry, up to six for the season</td></tr>
            <tr><th scope="row">60,000</th><td>Weekly milestone badge</td></tr>
            <tr><th scope="row">90,000</th><td>Weekly stretch badge</td></tr>
          </tbody>
        </table>
        <h2>Weekly prize drawings</h2>
        <p>On prize weeks, your credited steps earn one drawing entry at 35,000, two at 60,000 or three at 90,000. You can earn up to three entries for that week’s prize.</p>
        <table className="breakdown">
          <tbody>
            <tr><th scope="row">Under 35,000</th><td>No entries</td></tr>
            <tr><th scope="row">35,000 to 59,999</th><td>1 entry</td></tr>
            <tr><th scope="row">60,000 to 89,999</th><td>2 entries</td></tr>
            <tr><th scope="row">90,000 or more</th><td>3 entries</td></tr>
          </tbody>
        </table>
        <p>Weekly drawings go first to people who have not yet won that kind of prize, coffee or merchandise. If everyone eligible has, everyone is back in.</p>
        <h2>The finale</h2>
        <p>One Trilogy Sailing gift certificate goes to the highest verified season total. A second is drawn from everyone else using finale entries, so steady weeks add up.</p>
        <h2>Joining late</h2>
        <p>You can report the whole week you sign up in, including activity from before you joined. Earlier weeks cannot be reported.</p>
      </article>
    </Shell>
  );
}
