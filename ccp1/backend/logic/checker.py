def check_interactions(medicines):
    # TODO: Replace with real database check later
    if "Paracetamol" in medicines and "Ibuprofen" in medicines:
        return {
            "status": "unsafe",
            "message": "Paracetamol + Ibuprofen may increase risk of kidney issues."
        }
    return {
        "status": "safe",
        "message": "No major interactions found."
    }
