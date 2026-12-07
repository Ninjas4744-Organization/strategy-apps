export async function shareAssignmentFile(filename: string, contents: string | Uint8Array, mimeType: string): Promise<"shared" | "downloaded" | "cancelled"> {
	const file = new File([typeof contents === "string" ? contents : Uint8Array.from(contents).buffer], filename, {type: mimeType});
	if (navigator.canShare?.({files: [file]})) {
		try {
			await navigator.share({files: [file], title: "Scouting assignments"});
			return "shared";
		} catch (error) {
			if ((error as {name?: string}).name === "AbortError") return "cancelled";
			// Browsers can expose the API while blocking it. Keep a download available.
		}
	}
	const url = URL.createObjectURL(file);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60000);
	return "downloaded";
}
