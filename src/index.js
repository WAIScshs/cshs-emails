const nodemailer = require("nodemailer");
const util = require("util");

import email from "./email.html";

export default {
	async fetch(request, env, ctx) {
		const key = env.key;
		
		const transporter = nodemailer.createTransport({
			service : "gmail",
			auth: {
				user: "wais.cshs@gmail.com",
				pass: env.password
			}
		});

		const url = new URL(request.url);
		const method = request.method;
		const path = url.pathname;

		const map = new Map();
		map.set("/invite", {path: "join", subject: "CSHS Invitation"});
		map.set("/custom", {path: "custom", subject: "Custom Email"});

		if (method === "POST") {

			if (!map.has(path)) {
				return new Response("Invalid Path");
			}

			const file = map.get(path).path;
			let subject = map.get(path).subject;
			
			const contentType = request.headers.get("content-type");
			if (contentType && contentType.includes("application/json")) {
				try {
					const payload = await request.json();
					if (payload.key !== key) {
						return new Response("Invalid Key");
					}

					const response = await fetch(`https://raw.githubusercontent.com/WAIScshs/resource/refs/heads/main/html-emails/${file}.html`);
					let text = await response.text();

					if (path === "/custom") {
						subject = payload.subject;
						text = util.format(text, payload.header, payload.body);
					}

					const mailOptions = {
						from: 'wais.cshs@gmail.com',
						to: payload.emails,
						subject: subject,
						html: text
					};

					const info = await transporter.sendMail(mailOptions);
					console.log(info.response);

					return new Response("Success");

				} catch (error) {
					console.log(error);
					return new Response("Invalid Json");
				}
			} else {
				return new Response("Needs application json format");
			}
		}

		if (method === "GET" && path === "/send") {
			return new Response(email, {
				headers : {
					"Content-Type": "text/html"
				}
			});
		}

		if (method == "GET" && path == "/endpoints") {
			return new Response(JSON.stringify([...map.keys()]), {
				headers : {
					"Content-Type" : "application/json"
				}
			});
		}

		return Response.redirect(new URL("/send", url.origin));
	},

	async scheduled(controller, env, ctx) {
		const transporter = nodemailer.createTransport({
			service : "gmail",
			auth: {
				user: "wais.cshs@gmail.com",
				pass: env.password
			}
		});

		const peopleResponse = await fetch("https://sheets.wais-cshs.workers.dev/People");

		if (!peopleResponse.ok) return;

		const peopleData = await peopleResponse.json();
		const peopleValues = peopleData.values.splice(1);

		const people = [];

		for (const row of peopleValues) {
			const person = row[0];
			const name = row[1];
			const officer = JSON.parse(row[2].toLowerCase());
			const member = JSON.parse(row[3].toLowerCase());
			const candidate = JSON.parse(row[4].toLowerCase());
			const competition = JSON.parse(row[2].toLowerCase());

			people.push({
				person, 
				name, 
				officer, 
				member, 
				candidate, 
				competition
			});
		}

		const scheduleResponse = await fetch("https://sheets.wais-cshs.workers.dev/Schedule");

		if (!scheduleResponse.ok) return;

		const scheduleData = await scheduleResponse.json();
		const scheduleValues = scheduleData.values;

		const members = [];
		for (const person of people) {
			if (person.member) members.push(person.person);
		}

		const response = await fetch(`https://raw.githubusercontent.com/WAIScshs/resource/refs/heads/main/html-emails/custom.html`);
		const text = await response.text();

		const mailOptions = {
			from: "wais.cshs@gmail.com",
			to: members,
			subject: "",
			html: ""
		};

		const today = new Date(new Date().toDateString());

		function getNextMeeting(refDate, daysInBetween) {
			const msPerDay = 24 * 60 * 60 * 1000;
			const daysSinceRef = Math.floor((today - refDate) / msPerDay);

			if (daysSinceRef < 0) {
				const knownNextMeeting = refDate;
				knownNextMeeting.setDate(refDate.getDate() + 1);
				knownNextMeeting.setHours(0, 0, 0, 0);
				return knownNextMeeting;
			}

			const daysUntilNext = daysInBetween - (daysSinceRef % daysInBetween);
			const nextMeeting = new Date(today.getTime() + (daysUntilNext * msPerDay));
			return nextMeeting;
		}

		function generateEmail(event, date, days) {
			const content = { subject : null, body: null};
			const nextMeetingDate = getNextMeeting(date, days);
			const daysTillNextMeeting = Math.ceil((nextMeetingDate - today) / (1000 * 60 * 60 * 24));

			content.subject = `${event} Meeting - ${nextMeetingDate.toLocaleDateString()}`;
			
			const heading = "Invitation";
			const body = 
				`You are recieving this message because you are a part of the ${event}. ` +
				`This is our automated weekly notice for the next ${event} meeting.<br><br>` +
				`Our next meeting is on ${date.toLocaleDateString()} which is in ${daysTillNextMeeting} day(s). ` +
				`It is recommended that you bring your personal computer (PC) if you have one.`

			content.body = util.format(text, heading, body);

			return content;
		}

		const cshsIsActive = JSON.parse(scheduleValues[0][1].toLowerCase());
		if (cshsIsActive) {
			const emailData = generateEmail(
				"Computer Science Honors Society", 
				new Date(scheduleValues[0][0]), 
				14
			);
			mailOptions.subject = emailData.subject;
			mailOptions.html = emailData.body;
			const info = await transporter.sendMail(mailOptions);
			console.log(info);
		}

		const workshopIsActive = JSON.parse(scheduleValues[1][1].toLowerCase());
		if (workshopIsActive) {
			const emailData = generateEmail(
				"Computer Science Workshop", 
				new Date(scheduleValues[1][0]), 
				7
			);
			mailOptions.subject = emailData.subject;
			mailOptions.html = emailData.body;
			const info = await transporter.sendMail(mailOptions);
			console.log(info);
		}
	}
};
